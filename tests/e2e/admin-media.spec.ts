import sharp from "sharp";
import { expect, test, type Page } from "@playwright/test";

import {
  SERVICE_ROLE_KEY,
  signInWithMagicLink,
  SUPABASE_URL,
  uniqueEmail,
} from "./helpers";

async function createProperty(page: Page) {
  await page.goto("/admin/properties/new");
  await page.getByLabel(/^name/i).fill("Casa Media");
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
  // Navigate via href: a click right after the create redirect can be lost
  // on WebKit while the list re-renders. Section editing is covered by
  // admin-sections.spec.ts.
  await page.goto((await editLink.getAttribute("href"))!);
  await expect(page).toHaveURL(/sections\/[0-9a-f-]{36}$/);
  const match = page
    .url()
    .match(/properties\/([0-9a-f-]{36})\/sections\/([0-9a-f-]{36})$/);
  return { propertyId: match![1], sectionId: match![2] };
}

async function jpegWithExif(): Promise<Buffer> {
  return sharp({
    create: {
      width: 120,
      height: 80,
      channels: 3,
      background: { r: 200, g: 120, b: 40 },
    },
  })
    .jpeg()
    .withExif({ IFD0: { Make: "TestCam", Copyright: "gps-lat-48" } })
    .toBuffer();
}

test.describe("media upload", () => {
  test.setTimeout(120_000);

  test("upload an image, reject invalid files and videos", async ({
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo);
    await signInWithMagicLink(page, email);
    const propertyUrl = await createProperty(page);
    const { propertyId, sectionId } = await createSection(page, propertyUrl);

    const fileInput = page.locator('input[type="file"]');
    await expect(fileInput).toBeEnabled();

    // A valid JPEG with EXIF uploads and shows as Uploaded.
    const jpeg = await jpegWithExif();
    await fileInput.setInputFiles({
      name: "kitchen.jpg",
      mimeType: "image/jpeg",
      buffer: jpeg,
    });
    // Scope to the uploader row: the page also says "cannot be undone".
    const uploadRow = page.getByRole("listitem").filter({
      hasText: "kitchen.jpg",
    });
    await expect(uploadRow).toContainText(/done$/i, { timeout: 30_000 });
    await expect(
      page
        .getByRole("list", { name: /section media/i })
        .getByText(/^uploaded$/i),
    ).toBeVisible();

    // The media_assets row exists and the stored object has no EXIF.
    const rows = (await (
      await fetch(
        `${SUPABASE_URL}/rest/v1/media_assets?section_id=eq.${sectionId}&select=storage_path`,
        {
          headers: {
            apikey: SERVICE_ROLE_KEY,
            authorization: `Bearer ${SERVICE_ROLE_KEY}`,
          },
        },
      )
    ).json()) as { storage_path: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.storage_path).toMatch(
      new RegExp(`^${propertyId}/${sectionId}/[0-9a-f-]{36}\\.jpg$`),
    );

    const objectResponse = await fetch(
      `${SUPABASE_URL}/storage/v1/object/media/${rows[0]!.storage_path}`,
      {
        headers: {
          apikey: SERVICE_ROLE_KEY,
          authorization: `Bearer ${SERVICE_ROLE_KEY}`,
        },
      },
    );
    expect(objectResponse.ok).toBe(true);
    const stored = Buffer.from(await objectResponse.arrayBuffer());
    const storedMeta = await sharp(stored).metadata();
    expect(storedMeta.exif).toBeUndefined();

    // A text file renamed to .jpg is rejected as an invalid image.
    await fileInput.setInputFiles({
      name: "not-an-image.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("definitely not an image", "utf8"),
    });
    await expect(
      page.getByText(/not-an-image\.jpg:.*not a valid image/i),
    ).toBeVisible();

    // A file over the 15 MB image limit is rejected for size, naming the
    // file and the limit.
    await fileInput.setInputFiles({
      name: "too-big.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.alloc(16 * 1024 * 1024, 0),
    });
    await expect(
      page.getByText(/too-big\.jpg:.*images can be at most 15 MB/i),
    ).toBeVisible();

    // Videos are rejected because Mux is not configured in e2e.
    await fileInput.setInputFiles({
      name: "clip.mp4",
      mimeType: "video/mp4",
      buffer: Buffer.alloc(1024, 0),
    });
    await expect(
      page.getByText(/clip\.mp4:.*not available yet/i),
    ).toBeVisible();
  });
});
