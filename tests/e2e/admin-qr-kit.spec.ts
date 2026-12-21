import { expect, test } from "@playwright/test";

import { signInWithMagicLink, uniqueEmail } from "./helpers";

test.describe("admin QR kit", () => {
  test.setTimeout(90_000);

  test("property page links download A4 and A6 PDFs", async ({
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo);
    await signInWithMagicLink(page, email);

    await page.goto("/admin/properties/new");
    await page.getByLabel(/^name/i).fill("Casa QR Kit");
    await page.getByLabel(/wi-?fi network name|ssid/i).fill("CasaQRNet");
    const createButton = page.getByRole("button", { name: /create/i });
    await expect(createButton).toBeEnabled();
    await createButton.click();
    await expect(page).toHaveURL(/\/admin\/properties\/[0-9a-f-]{36}$/);

    // Set a Wi-Fi password so the PDF embeds it in the Wi-Fi QR.
    await page.getByLabel(/wi-?fi password/i).fill("e2e-qr-secret-42");
    const saveButton = page.getByRole("button", { name: /save password/i });
    await expect(saveButton).toBeEnabled();
    await saveButton.click();
    await expect(page.getByText(/password set/i)).toBeVisible();

    // Both download links are visible.
    const a4 = page.getByRole("link", { name: /download a4 pdf/i });
    const a6 = page.getByRole("link", { name: /download a6 card pdf/i });
    await expect(a4).toBeVisible();
    await expect(a6).toBeVisible();

    for (const link of [a4, a6]) {
      const href = await link.getAttribute("href");
      expect(href).toMatch(/qr-kit\?format=a[46]/);
      const response = await page.request.get(href!);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toBe("application/pdf");
      const body = await response.body();
      expect(body.subarray(0, 4).toString()).toBe("%PDF");
    }
  });

  test("unauthenticated requests are redirected to sign-in", async ({
    playwright,
    baseURL,
  }) => {
    const context = await playwright.request.newContext({ baseURL });
    const response = await context.get(
      "/admin/properties/11111111-1111-4111-8111-111111111111/qr-kit?format=a4",
      { maxRedirects: 0 },
    );
    expect(response.status()).toBe(307);
    expect(response.headers()["location"]).toContain("/admin/sign-in");
    await context.dispose();
  });
});
