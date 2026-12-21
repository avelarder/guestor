import { createHmac } from "node:crypto";
import { gzipSync } from "node:zlib";

import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { SignJWT } from "jose";

import { SERVICE_ROLE_KEY, SUPABASE_URL, uniqueEmail } from "./helpers";

// Guest routes must stay under 150 KB of JS (gzip, production build). This
// spec only makes sense against `pnpm start`, so it is gated on E2E_PROD=1
// (playwright.config.ts switches the webServer to `pnpm build && pnpm start`).
const BUDGET_BYTES = 150 * 1024;

const PEPPER = process.env.STAY_CODE_PEPPER ?? "e2e-only-stay-code-pepper";
// Same precedence as playwright.config.ts — the server signs/verifies with
// the same value, so this is the only secret that produces a valid cookie.
const SESSION_SECRET =
  process.env.GUEST_SESSION_SECRET ??
  "e2e-only-guest-session-secret-0123456789abcdef";

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function hashCode(propertyId: string, code: string): string {
  return createHmac("sha256", PEPPER)
    .update(`${propertyId}:${code}`)
    .digest("hex");
}

// Signs the guest_session cookie exactly like signGuestSession in
// lib/auth/guest-session.ts — the form is never exercised, so the prod run
// never touches the stay-code rate limiter.
async function signGuestSessionCookie({
  propertyId,
  stayId,
  sessionId,
  expiresAt,
}: {
  propertyId: string;
  stayId: string;
  sessionId: string;
  /** Milliseconds since epoch. */
  expiresAt: number;
}): Promise<string> {
  return new SignJWT({
    property_id: propertyId,
    stay_id: stayId,
    session_id: sessionId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt / 1000))
    .sign(new TextEncoder().encode(SESSION_SECRET));
}

async function seedAndUnlock(
  page: Page,
  testInfo: { project: { name: string } },
): Promise<{ slug: string; sectionId: string }> {
  const email = uniqueEmail(testInfo);
  const { data: user, error: userError } = await supabase.auth.admin.createUser(
    { email, email_confirm: true },
  );
  if (userError) throw userError;

  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const slug = `e2e-b-${unique}`.toLowerCase();
  const { data: property, error: propertyError } = await supabase
    .from("properties")
    .insert({
      owner_id: user.user.id,
      slug,
      name: `Casa Budget ${unique}`,
      timezone: "UTC",
      default_locale: "en",
      wifi_ssid: `E2E-${unique}`,
    })
    .select("id")
    .single();
  if (propertyError) throw propertyError;

  const { data: section, error: sectionError } = await supabase
    .from("sections")
    .insert({
      property_id: property.id,
      name: `Kitchen ${unique}`,
      icon: "cooking-pot",
      kind: "inside",
      position: 1,
    })
    .select("id")
    .single();
  if (sectionError) throw sectionError;

  // A published image and video so the gallery is exercised under the
  // budget (issue #16). The image needs a real object in the media bucket.
  const jpeg = Buffer.from(
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQBAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhADEAAAAT8n/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AqA//2Q==",
    "base64",
  );
  const imagePath = `${property.id}/${section.id}/${crypto.randomUUID()}.jpg`;
  const { error: uploadError } = await supabase.storage
    .from("media")
    .upload(imagePath, jpeg, { contentType: "image/jpeg" });
  if (uploadError) throw uploadError;
  const { error: mediaError } = await supabase.from("media_assets").insert([
    {
      property_id: property.id,
      section_id: section.id,
      kind: "image",
      status: "published",
      storage_path: imagePath,
      caption: "Budget photo",
      alt: "Budget photo alt",
      width: 64,
      height: 48,
    },
    {
      property_id: property.id,
      section_id: section.id,
      kind: "video",
      status: "published",
      mux_upload_id: `mux-upload-${crypto.randomUUID()}`,
      mux_playback_id: "budgetplay01",
      caption: "Budget video",
      alt: "Budget video alt",
    },
  ]);
  if (mediaError) throw mediaError;

  const checkOut = new Date(Date.now() + 3 * 86_400_000);
  const { data: stay, error: stayError } = await supabase
    .from("stays")
    .insert({
      property_id: property.id,
      check_in: new Date(Date.now() - 86_400_000).toISOString(),
      check_out: checkOut.toISOString(),
      code_hash: hashCode(property.id, "123456"),
      status: "active",
    })
    .select("id")
    .single();
  if (stayError) throw stayError;

  // Session expiry mirrors createGuestSession: check_out + 12 h.
  const expiresAt = checkOut.getTime() + 12 * 3_600_000;
  const { data: session, error: sessionError } = await supabase
    .from("guest_sessions")
    .insert({
      property_id: property.id,
      stay_id: stay.id,
      expires_at: new Date(expiresAt).toISOString(),
      locale: "en",
    })
    .select("id")
    .single();
  if (sessionError) throw sessionError;

  const token = await signGuestSessionCookie({
    propertyId: property.id,
    stayId: stay.id,
    sessionId: session.id,
    expiresAt,
  });
  await page.context().addCookies([
    {
      name: "guest_session",
      value: token,
      url: "http://localhost:3000",
    },
  ]);

  await page.goto(`/${slug}`);
  await expect(
    page.getByText(/check-out|salida|départ/i).first(),
  ).toBeVisible();

  return { slug, sectionId: section.id };
}

// Sum the gzip size of every script resource the page loaded.
async function gzipJsBytes(page: Page): Promise<number> {
  const urls = await page.evaluate(() =>
    (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
      .filter((e) => e.initiatorType === "script")
      .map((e) => e.name),
  );
  let total = 0;
  for (const url of new Set(urls)) {
    const response = await page.request.get(url);
    total += gzipSync(await response.body()).length;
  }
  return total;
}

test.describe("guest JS budget", () => {
  test.skip(process.env.E2E_PROD !== "1", "production build only (E2E_PROD=1)");
  test.setTimeout(120_000);

  test("landing and section pages stay under 150 KB gzip", async ({
    page,
  }, testInfo) => {
    const { slug, sectionId } = await seedAndUnlock(page, testInfo);

    const landingBytes = await gzipJsBytes(page);
    console.log(`landing /${slug}: ${landingBytes} bytes gzip JS`);
    expect(landingBytes).toBeLessThan(BUDGET_BYTES);

    await page.goto(`/${slug}/sections/${sectionId}`);
    const sectionBytes = await gzipJsBytes(page);
    console.log(`section page: ${sectionBytes} bytes gzip JS`);
    expect(sectionBytes).toBeLessThan(BUDGET_BYTES);

    // Wizard route (issue #17): server-rendered QR, no extra client JS.
    await page.goto(`/${slug}/welcome/wifi`);
    const welcomeBytes = await gzipJsBytes(page);
    console.log(`welcome/wifi page: ${welcomeBytes} bytes gzip JS`);
    expect(welcomeBytes).toBeLessThan(BUDGET_BYTES);
  });
});
