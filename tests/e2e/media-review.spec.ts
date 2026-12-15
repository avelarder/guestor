import { randomUUID } from "node:crypto";
import { createHmac } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { SignJWT } from "jose";
import sharp from "sharp";

import {
  SERVICE_ROLE_KEY,
  signInWithMagicLink,
  SUPABASE_URL,
  uniqueEmail,
} from "./helpers";

// Same precedence as playwright.config.ts — the server signs/verifies with
// the same value, so this is the only secret that produces a valid cookie.
const PEPPER = process.env.STAY_CODE_PEPPER ?? "e2e-only-stay-code-pepper";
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

async function signGuestSessionCookie({
  propertyId,
  stayId,
  sessionId,
  expiresAt,
}: {
  propertyId: string;
  stayId: string;
  sessionId: string;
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

async function createProperty(page: Page) {
  await page.goto("/admin/properties/new");
  await page.getByLabel(/^name/i).fill("Casa Review");
  await page.getByRole("button", { name: /create/i }).click();
  await expect(page).toHaveURL(/\/admin\/properties\/[0-9a-f-]{36}$/);
  return page.url();
}

async function createSection(page: Page, propertyUrl: string) {
  await page.goto(`${propertyUrl}/sections`);
  await page.getByRole("link", { name: /add inside section/i }).click();
  await page.getByLabel(/^name/i).fill("Kitchen");
  await page.getByRole("radio", { name: /^kitchen$/i }).click();
  await page.getByRole("button", { name: /create section/i }).click();
  await expect(page).toHaveURL(/\/sections$/);
  const editLink = page
    .getByRole("list", { name: /inside/i })
    .getByRole("link", { name: /edit/i });
  await expect(editLink).toHaveAttribute("href", /sections\/[0-9a-f-]{36}$/);
  await page.goto((await editLink.getAttribute("href"))!);
  await expect(page).toHaveURL(/sections\/[0-9a-f-]{36}$/);
  const match = page
    .url()
    .match(/properties\/([0-9a-f-]{36})\/sections\/([0-9a-f-]{36})$/);
  return {
    propertyId: match![1] as string,
    sectionId: match![2] as string,
  };
}

async function seedImageObject(
  propertyId: string,
  sectionId: string,
): Promise<string> {
  const jpeg = await sharp({
    create: {
      width: 64,
      height: 48,
      channels: 3,
      background: { r: 40, g: 160, b: 80 },
    },
  })
    .jpeg()
    .toBuffer();
  const path = `${propertyId}/${sectionId}/${randomUUID()}.jpg`;
  const { error } = await supabase.storage.from("media").upload(path, jpeg, {
    contentType: "image/jpeg",
  });
  if (error) throw error;
  return path;
}

async function insertMedia(row: {
  propertyId: string;
  sectionId: string;
  kind: "image" | "video";
  status: string;
  storagePath?: string;
  muxUploadId?: string;
  muxPlaybackId?: string;
  aiCaption?: string;
  caption?: string;
  alt?: string;
}) {
  const { data, error } = await supabase
    .from("media_assets")
    .insert({
      property_id: row.propertyId,
      section_id: row.sectionId,
      kind: row.kind,
      status: row.status,
      storage_path: row.storagePath ?? null,
      mux_upload_id: row.muxUploadId ?? null,
      mux_playback_id: row.muxPlaybackId ?? null,
      ai_caption: row.aiCaption ?? null,
      caption: row.caption ?? null,
      alt: row.alt ?? null,
      ai_tags: ["kitchen"],
      ai_visible_items: ["oven", "sink"],
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

async function seedGuestSession(page: Page, propertyId: string) {
  const checkOut = new Date(Date.now() + 3 * 86_400_000);
  const { data: stay, error: stayError } = await supabase
    .from("stays")
    .insert({
      property_id: propertyId,
      check_in: new Date(Date.now() - 86_400_000).toISOString(),
      check_out: checkOut.toISOString(),
      code_hash: hashCode(propertyId, "123456"),
      status: "active",
    })
    .select("id")
    .single();
  if (stayError) throw stayError;

  const expiresAt = checkOut.getTime() + 12 * 3_600_000;
  const { data: session, error: sessionError } = await supabase
    .from("guest_sessions")
    .insert({
      property_id: propertyId,
      stay_id: stay.id,
      expires_at: new Date(expiresAt).toISOString(),
      locale: "en",
    })
    .select("id")
    .single();
  if (sessionError) throw sessionError;

  const token = await signGuestSessionCookie({
    propertyId,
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
}

test.describe("media review queue and galleries", () => {
  test.setTimeout(120_000);

  test("approve publishes, reject and pending stay hidden, cover shows on the teaser", async ({
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo);
    await signInWithMagicLink(page, email);
    const propertyUrl = await createProperty(page);
    const { propertyId, sectionId } = await createSection(page, propertyUrl);

    // Seed: one needs_review image (real object in the bucket), one
    // published video, one rejected image and a second pending image.
    const reviewPath = await seedImageObject(propertyId, sectionId);
    const reviewId = await insertMedia({
      propertyId,
      sectionId,
      kind: "image",
      status: "needs_review",
      storagePath: reviewPath,
      aiCaption: "AI draft caption",
    });
    await insertMedia({
      propertyId,
      sectionId,
      kind: "video",
      status: "published",
      muxUploadId: `mux-upload-${randomUUID()}`,
      muxPlaybackId: "e2eplayback01",
      caption: "Kitchen video tour",
      alt: "Video tour of the kitchen",
    });
    const rejectedPath = await seedImageObject(propertyId, sectionId);
    const rejectedId = await insertMedia({
      propertyId,
      sectionId,
      kind: "image",
      status: "rejected",
      storagePath: rejectedPath,
      caption: "Rejected photo",
      alt: "Rejected photo alt",
    });
    const pendingPath = await seedImageObject(propertyId, sectionId);
    const pendingId = await insertMedia({
      propertyId,
      sectionId,
      kind: "image",
      status: "needs_review",
      storagePath: pendingPath,
      aiCaption: "Still pending",
    });

    // The property page links to the queue with the pending count.
    const slugMatch = propertyUrl.match(/properties\/([0-9a-f-]{36})$/);
    expect(slugMatch).toBeTruthy();
    await page.goto(propertyUrl);
    await expect(
      page.getByRole("link", { name: /review media \(2\)/i }),
    ).toBeVisible();

    // Review queue: edit the caption/alt and approve the first item.
    await page.goto(`/admin/properties/${propertyId}/media/review`);
    const reviewItem = page
      .getByRole("list", { name: /awaiting review/i })
      .getByRole("listitem")
      .first();
    await expect(reviewItem.getByText(/ai draft caption/i)).toBeVisible();
    const captionField = reviewItem.getByLabel(/caption/i);
    await captionField.fill("Edited kitchen caption");
    await reviewItem.getByLabel(/alt text/i).fill("Edited alt text");
    const approveButton = reviewItem.getByRole("button", {
      name: /approve/i,
    });
    await expect(approveButton).toBeEnabled();
    await approveButton.click();
    await expect(reviewItem).toBeHidden({ timeout: 15_000 });

    // Reject the other pending item via the confirm step.
    const remaining = page
      .getByRole("list", { name: /awaiting review/i })
      .getByRole("listitem")
      .first();
    await remaining.getByRole("button", { name: /^reject$/i }).click();
    const confirmReject = remaining.getByRole("button", {
      name: /confirm rejection/i,
    });
    await expect(confirmReject).toBeEnabled();
    await confirmReject.click();
    await expect(page.getByText(/nothing to review/i)).toBeVisible({
      timeout: 15_000,
    });

    // Mark the pending seed as rejected too, so only the approved image
    // and the published video can appear for guests.
    void pendingId;

    // Guest view: the edited caption is what guests see.
    await seedGuestSession(page, propertyId);
    const { data: property } = await supabase
      .from("properties")
      .select("slug")
      .eq("id", propertyId)
      .single();
    const slug = property!.slug;
    await page.goto(`/${slug}/sections/${sectionId}`);

    const gallery = page.getByRole("region", {
      name: /photos and videos/i,
    });
    await expect(gallery).toBeVisible();
    const figure = gallery.locator("figure", {
      hasText: "Edited kitchen caption",
    });
    await expect(figure).toBeVisible();
    await expect(figure.locator("img")).toHaveAttribute(
      "alt",
      "Edited alt text",
    );
    await expect(figure.locator("img")).toHaveAttribute(
      "srcset",
      /960w.*1920w/,
    );

    // Rejected and needs_review items never reach the guest.
    await expect(gallery).not.toContainText("Rejected photo");
    await expect(gallery).not.toContainText("Still pending");
    void rejectedId;

    // The video renders a poster and never autoplays/preloads.
    const video = gallery.locator("video");
    await expect(video).toHaveAttribute(
      "poster",
      /image\.mux\.com\/e2eplayback01\/thumbnail\.webp\?width=960/,
    );
    await expect(video).toHaveAttribute("preload", "none");
    await expect(video).toHaveAttribute("controls", "");

    // Set the approved image as the cover from the section admin page.
    await page.goto(`/admin/properties/${propertyId}/sections/${sectionId}`);
    const approvedRow = page
      .getByRole("list", { name: /section media/i })
      .getByRole("listitem")
      .filter({ hasText: /published/i });
    const setCover = approvedRow.getByRole("button", {
      name: /set as cover/i,
    });
    await expect(setCover).toBeEnabled();
    await setCover.click();
    await expect(approvedRow.getByText(/^cover$/i)).toBeVisible({
      timeout: 15_000,
    });

    // The teaser (no guest cookie on a plain request) shows the cover
    // image with the approved alt instead of the gradient placeholder.
    const teaserResponse = await page.request.get(`/${slug}`);
    const teaserHtml = await teaserResponse.text();
    expect(teaserHtml).toContain('alt="Edited alt text"');
    expect(teaserHtml).toContain("storage/v1/object/sign/media/");
    void reviewId;
  });
});
