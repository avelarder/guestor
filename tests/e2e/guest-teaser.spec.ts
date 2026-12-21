import { createHmac } from "node:crypto";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { SERVICE_ROLE_KEY, SUPABASE_URL, uniqueEmail } from "./helpers";

// Must match playwright.config.ts webServer.env precedence: the explicit
// env var always wins over .env.local inside the dev server.
const PEPPER = process.env.STAY_CODE_PEPPER ?? "e2e-only-stay-code-pepper";

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function hashCode(propertyId: string, code: string): string {
  return createHmac("sha256", PEPPER)
    .update(`${propertyId}:${code}`)
    .digest("hex");
}

function isoDays(offsetDays: number): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString();
}

type Seeded = {
  propertyId: string;
  slug: string;
  name: string;
  stayId: string;
  code: string;
  marker: string;
  wifiSsid: string;
};

// Each test seeds its own property so the in-memory rate-limit key
// (property + IP) never collides between tests or projects.
async function seedStay(testInfo: {
  project: { name: string };
}): Promise<Seeded> {
  const email = uniqueEmail(testInfo);
  const { data: user, error: userError } = await supabase.auth.admin.createUser(
    {
      email,
      email_confirm: true,
    },
  );
  if (userError) throw userError;
  // A trigger on auth.users already creates the admins row.

  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const name = `Casa E2E ${unique}`;
  const slug = `e2e-${unique}`.toLowerCase();
  const marker = `STAY-ONLY-MARKER-${unique}`;
  const wifiSsid = `E2E-HIDDEN-${unique}`;

  const { data: property, error: propertyError } = await supabase
    .from("properties")
    .insert({
      owner_id: user.user.id,
      slug,
      name,
      timezone: "UTC",
      default_locale: "en",
      wifi_ssid: wifiSsid,
    })
    .select("id")
    .single();
  if (propertyError) throw propertyError;

  const code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
  const { data: stay, error: stayError } = await supabase
    .from("stays")
    .insert({
      property_id: property.id,
      check_in: isoDays(-1),
      check_out: isoDays(3),
      code_hash: hashCode(property.id, code),
      status: "active",
    })
    .select("id")
    .single();
  if (stayError) throw stayError;

  const { error: itemError } = await supabase.from("knowledge_items").insert({
    property_id: property.id,
    type: "faq",
    title: marker,
    body_md: `body ${marker}`,
    visibility: "stay_only",
  });
  if (itemError) throw itemError;

  return {
    propertyId: property.id,
    slug,
    name,
    stayId: stay.id,
    code,
    marker,
    wifiSsid,
  };
}

// After unlock the guest lands on the welcome wizard (#17); skipping past
// it, the landing page (#13) replaces the teaser: the property name stays,
// the stay-code form is gone and the quick tiles appear.
async function expectUnlocked(
  page: import("@playwright/test").Page,
  name: string,
  slug: string,
) {
  await expect(page).toHaveURL(new RegExp(`/${slug}/welcome/`), {
    timeout: 30_000,
  });
  await page.goto(`/${slug}`);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(
    page.getByLabel(/stay code|código|código de estancia/i),
  ).toBeHidden();
  await expect(
    page.getByText(/check-out|salida|départ/i).first(),
  ).toBeVisible();
}

async function fillAndSubmitCode(
  page: import("@playwright/test").Page,
  code: string,
) {
  // The submit button is disabled until hydration; typing before that can be
  // wiped by hydration, so wait for it first.
  const submit = page.getByRole("button", { name: /unlock|abrir/i });
  await expect(submit).toBeEnabled();
  await page.getByLabel(/stay code|código|código de estancia/i).fill(code);
  await submit.click();
}

test.describe("guest teaser and stay session", () => {
  test.setTimeout(120_000);

  test("teaser shows name and language selector, without stay_only data", async ({
    page,
  }, testInfo) => {
    const seeded = await seedStay(testInfo);
    const response = await page.request.get(`/${seeded.slug}`);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain(seeded.name);
    expect(html).not.toContain(seeded.marker);
    expect(html).not.toContain(seeded.wifiSsid);

    await page.goto(`/${seeded.slug}`);
    await expect(
      page.getByRole("heading", { name: seeded.name }),
    ).toBeVisible();
    await expect(
      page.getByLabel(/language|idioma|langue|sprache|língua|lingua/i),
    ).toBeVisible();
    await expect(page.getByLabel(/stay code/i)).toBeVisible();
  });

  test("wrong code shows a friendly error; correct code unlocks", async ({
    page,
    context,
  }, testInfo) => {
    const seeded = await seedStay(testInfo);
    await page.goto(`/${seeded.slug}`);

    await fillAndSubmitCode(page, "000000");
    await expect(page.locator("p[role=alert]")).toBeVisible();

    await fillAndSubmitCode(page, seeded.code);
    await expectUnlocked(page, seeded.name, seeded.slug);

    const cookies = await context.cookies();
    const session = cookies.find((c) => c.name === "guest_session");
    expect(session).toBeDefined();
    expect(session?.httpOnly).toBe(true);
  });

  test("a stale cookie is replaced by the fresh session on verify", async ({
    page,
    context,
  }, testInfo) => {
    const seeded = await seedStay(testInfo);
    await context.addCookies([
      {
        name: "guest_session",
        value: "stale-garbage-token",
        url: "http://localhost:3000",
      },
    ]);
    await page.goto(`/${seeded.slug}`);
    await fillAndSubmitCode(page, seeded.code);
    await expectUnlocked(page, seeded.name, seeded.slug);

    const cookies = await context.cookies();
    const session = cookies.find((c) => c.name === "guest_session");
    expect(session).toBeDefined();
    expect(session?.value).not.toBe("stale-garbage-token");
    const payload = JSON.parse(
      Buffer.from(session?.value.split(".")[1] ?? "", "base64url").toString(),
    );
    expect(payload.session_id).toBeTruthy();
    expect(payload.stay_id).toBe(seeded.stayId);
  });

  test("a non-6-digit input shows an inline error without a request", async ({
    page,
  }, testInfo) => {
    const seeded = await seedStay(testInfo);
    await page.goto(`/${seeded.slug}`);

    let requests = 0;
    page.on("request", (r) => {
      if (r.url().includes("/api/stay/verify")) requests++;
    });
    await fillAndSubmitCode(page, "12");
    await expect(page.locator("p[role=alert]")).toHaveText(/6-digit/i);
    expect(requests).toBe(0);
  });

  test("revoking the stay returns the guest to the teaser", async ({
    page,
  }, testInfo) => {
    const seeded = await seedStay(testInfo);
    await page.goto(`/${seeded.slug}`);
    await fillAndSubmitCode(page, seeded.code);
    await expectUnlocked(page, seeded.name, seeded.slug);

    // Mirror revoke_stay: cancel the stay and revoke open sessions.
    const { error } = await supabase
      .from("stays")
      .update({ status: "cancelled" })
      .eq("id", seeded.stayId);
    expect(error).toBeNull();
    const { error: sessionError } = await supabase
      .from("guest_sessions")
      .update({ revoked_at: new Date().toISOString() })
      .eq("stay_id", seeded.stayId)
      .is("revoked_at", null);
    expect(sessionError).toBeNull();

    await page.reload();
    await expect(
      page.getByRole("heading", { name: seeded.name }),
    ).toBeVisible();
    await expect(page.getByLabel(/stay code/i)).toBeVisible();
  });

  test("regenerating the code invalidates the old session and code", async ({
    page,
  }, testInfo) => {
    const seeded = await seedStay(testInfo);
    await page.goto(`/${seeded.slug}`);
    await fillAndSubmitCode(page, seeded.code);
    await expectUnlocked(page, seeded.name, seeded.slug);

    // Mirror regenerate_stay_code: new hash + revoke open sessions.
    const newCode = String((Number(seeded.code) + 1) % 1_000_000).padStart(
      6,
      "0",
    );
    const { error } = await supabase
      .from("stays")
      .update({ code_hash: hashCode(seeded.propertyId, newCode) })
      .eq("id", seeded.stayId);
    expect(error).toBeNull();
    const { error: sessionError } = await supabase
      .from("guest_sessions")
      .update({ revoked_at: new Date().toISOString() })
      .eq("stay_id", seeded.stayId)
      .is("revoked_at", null);
    expect(sessionError).toBeNull();

    await page.reload();
    await expect(page.getByLabel(/stay code/i)).toBeVisible();

    await fillAndSubmitCode(page, seeded.code);
    await expect(page.locator("p[role=alert]")).toBeVisible();
    await expect(
      page.getByText(
        /not right|no es correcto|pas correct|nicht richtig|não está correto|non è corretto/i,
      ),
    ).toBeVisible();
  });

  test("the 6th attempt within 15 minutes is locked out", async ({
    page,
  }, testInfo) => {
    const seeded = await seedStay(testInfo);
    await page.goto(`/${seeded.slug}`);

    for (let i = 0; i < 5; i++) {
      await fillAndSubmitCode(page, `00000${i}`);
      await expect(page.locator("p[role=alert]")).toBeVisible();
    }

    // Even the correct code is rejected while locked out.
    await fillAndSubmitCode(page, seeded.code);
    await expect(page.locator("p[role=alert]")).toContainText(
      /too many|demasiados|trop de|zu viele|demasiadas|troppi/i,
    );
  });

  test("an unknown slug returns 404", async ({ page }) => {
    const response = await page.request.get(`/no-such-place-${Date.now()}`);
    // notFound() streams inside <Suspense>, so assert the rendered UI.
    await page.goto(`/no-such-place-${Date.now()}`);
    await expect(
      page.getByText(/could not be found|404/i).first(),
    ).toBeVisible();
    expect([200, 404]).toContain(response.status());
  });
});
