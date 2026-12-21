import { expect, test } from "@playwright/test";

import { signInWithMagicLink, uniqueEmail } from "./helpers";

// Controlled inputs reject programmatic value changes until hydration has
// attached React's onChange; retry the fill until the value sticks.
async function fillControlled(
  locator: import("@playwright/test").Locator,
  value: string,
) {
  await expect(async () => {
    await locator.fill(value);
    // Give React a beat to process (or wipe) the filled value before
    // asserting it persisted.
    await locator.page().waitForTimeout(500);
    await expect(locator).toHaveValue(value);
  }).toPass({ timeout: 15000 });
}

test.describe("property management", () => {
  // Magic-link polling plus several navigations can exceed 30s on the
  // slower mobile-emulation project.
  test.setTimeout(90_000);
  test("create, edit, wifi and delete a property", async ({
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo);
    const password = "e2e-wifi-secret-42";
    const responses: string[] = [];
    page.on("response", (response) => {
      response
        .text()
        .then((body) => responses.push(body))
        .catch(() => {});
    });

    await signInWithMagicLink(page, email);
    await expect(page).toHaveURL(/\/admin$/);

    // Empty state links to the create page.
    await expect(
      page.getByRole("link", { name: /first property/i }),
    ).toBeVisible();
    await page.getByRole("link", { name: /first property/i }).click();
    await expect(page).toHaveURL(/\/admin\/properties\/new$/);

    // Create: slug is generated from the name; only name is required here.
    await page.getByLabel(/^name/i).fill("Casa E2E");
    await page.getByLabel(/wi-?fi network name|ssid/i).fill("CasaE2ENet");
    await page.getByRole("button", { name: /create/i }).click();
    await expect(page).toHaveURL(/\/admin\/properties\/[0-9a-f-]{36}$/);
    const editUrl = page.url();

    // The slug field shows the generated address.
    const slugInput = page.getByLabel(/guest address/i);
    await expect(slugInput).toHaveValue(/^casa-e2e-[a-z0-9]{4}$/);
    const createdSlug = await slugInput.inputValue();

    // Back on the list: card with guest URL and Edit link.
    await page.goto("/admin");
    await expect(page.getByText("Casa E2E")).toBeVisible();
    await expect(page.getByText(/\/casa-e2e-[a-z0-9]{4}/)).toBeVisible();

    // Duplicate slug → field error. Reuse the slug just created so the
    // assertion does not depend on hardcoded values across parallel workers.
    await page.goto("/admin/properties/new");
    await page.getByLabel(/^name/i).fill("Dup");
    await fillControlled(page.getByLabel(/guest address/i), createdSlug);
    await page.getByRole("button", { name: /create/i }).click();
    await expect(page.locator("#slug-error")).toBeVisible();

    // Edit: changing the slug shows the warning.
    await page.goto(editUrl);
    const slug = page.getByLabel(/guest address/i);
    // Type until React's controlled onChange has attached and the warning
    // renders — retries keep appending "x", which always differs from the
    // original slug.
    await expect(async () => {
      await slug.click();
      await slug.press("End");
      await slug.pressSequentially("x");
      await expect(
        page.getByText(/printed QR codes|códigos QR impresos/i),
      ).toBeVisible({
        timeout: 2000,
      });
    }).toPass({ timeout: 20000 });
    await fillControlled(slug, createdSlug);

    // Wi-Fi password: save → "Password set" + Replace, input gone; then
    // Clear → input back, "Password set" gone.
    await page.getByLabel(/wi-?fi password/i).fill(password);
    await page.getByRole("button", { name: /save password/i }).click();
    await expect(page.getByText(/password set/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /replace/i })).toBeVisible();
    await expect(page.getByLabel(/wi-?fi password/i)).toHaveCount(0);

    // The password must not appear in HTML or any network payload.
    const html = await page.content();
    expect(html).not.toContain(password);
    for (const body of responses) {
      expect(body).not.toContain(password);
    }

    await page.getByRole("button", { name: /clear/i }).click();
    await expect(page.getByLabel(/wi-?fi password/i)).toBeVisible();
    await expect(page.getByText(/password set/i)).toHaveCount(0);

    // Re-set it so the delete flow runs against a secret-bearing property,
    // then reload: state must come from the server, still without leaks.
    await page.getByLabel(/wi-?fi password/i).fill(password);
    await page.getByRole("button", { name: /save password/i }).click();
    await expect(page.getByText(/password set/i)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/password set/i)).toBeVisible();
    const reloadedHtml = await page.content();
    expect(reloadedHtml).not.toContain(password);
    for (const body of responses) {
      expect(body).not.toContain(password);
    }

    // Delete: type the name until React's controlled input reports it and
    // enables the button (retries after hydration wipes).
    const confirmInput = page.getByLabel(/type .* to confirm|confirm/i);
    const deleteButton = page.getByRole("button", {
      name: /delete property/i,
    });
    await expect(async () => {
      await confirmInput.fill("");
      await confirmInput.pressSequentially("Casa E2E");
      await expect(deleteButton).toBeEnabled({ timeout: 2000 });
    }).toPass({ timeout: 20000 });
    await deleteButton.click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("main").getByText("Casa E2E")).toHaveCount(0);
  });

  test("admin B gets 404 on admin A's edit URL", async ({ page }, testInfo) => {
    const emailA = uniqueEmail(testInfo);
    await signInWithMagicLink(page, emailA);
    await page.goto("/admin/properties/new");
    await page.getByLabel(/^name/i).fill("Casa A Only");
    await page.getByRole("button", { name: /create/i }).click();
    await expect(page).toHaveURL(/\/admin\/properties\/[0-9a-f-]{36}$/);
    const editUrl = page.url();

    // Sign admin A out first: the sign-in page redirects signed-in users
    // to /admin, so admin B can only request a link after sign-out.
    await page.goto("/admin");
    await page.getByRole("button", { name: /sign out|cerrar sesión/i }).click();
    await expect(page).toHaveURL(/\/admin\/sign-in$/);

    const emailB = uniqueEmail(testInfo);
    await signInWithMagicLink(page, emailB);
    await page.goto(editUrl);
    // notFound() streams inside <Suspense>, so the status can be 200;
    // assert the rendered not-found UI instead.
    await expect(
      page.getByText(/could not be found|404/i).first(),
    ).toBeVisible();
  });
});
