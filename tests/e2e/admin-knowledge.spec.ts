import { expect, test, type Page } from "@playwright/test";

import { signInWithMagicLink, uniqueEmail } from "./helpers";

async function createPropertyWithTemplate(page: Page, template?: string) {
  await page.goto("/admin/properties/new");
  await page.getByLabel(/^name/i).fill("Casa Conocimiento");
  if (template) {
    await page.getByLabel(/start from template/i).selectOption(template);
  }
  await page.getByRole("button", { name: /create/i }).click();
  await expect(page).toHaveURL(
    /\/admin\/properties\/[0-9a-f-]{36}(\/knowledge)?$/,
  );
  return `${page.url().replace(/\/knowledge$/, "")}/knowledge`;
}

test.describe("knowledge items", () => {
  // Magic-link polling plus several navigations can exceed 30s on the
  // slower mobile-emulation project.
  test.setTimeout(120_000);

  test("apartment template pre-fills items; edit and delete work", async ({
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo);
    await signInWithMagicLink(page, email);

    const knowledgeUrl = await createPropertyWithTemplate(page, "apartment");
    await page.goto(knowledgeUrl);

    // The template pack landed: sections, schedule summary, stay_only badge.
    await expect(page.getByText("Trash collection")).toBeVisible();
    await expect(page.getByText("Tue, Fri · 19:00")).toBeVisible();
    await expect(page.getByText("Wi-Fi")).toBeVisible();
    await expect(page.getByText(/guests with a stay/i).first()).toBeVisible();
    await expect(page.getByText("Emergency number")).toBeVisible();

    // Edit the Wi-Fi item.
    await page
      .getByRole("listitem")
      .filter({ hasText: "Wi-Fi" })
      .getByRole("link", { name: /edit/i })
      .click();
    await expect(page).toHaveURL(/knowledge\/[0-9a-f-]{36}$/);
    await page.getByLabel(/^title/i).fill("Wi-Fi (updated)");
    await page.getByRole("button", { name: /save item/i }).click();
    await expect(page.getByText(/item saved/i)).toBeVisible();

    // Delete it behind the confirm step.
    await page.getByRole("button", { name: /^delete item$/i }).click();
    await page.getByRole("button", { name: /yes, delete/i }).click();
    await expect(page).toHaveURL(knowledgeUrl);
    await expect(page.getByText("Wi-Fi (updated)")).toHaveCount(0);
  });

  test("empty property: schedule editor, contact validation, template errors", async ({
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo);
    await signInWithMagicLink(page, email);

    const knowledgeUrl = await createPropertyWithTemplate(page);
    await page.goto(knowledgeUrl);

    // Empty state with the template picker.
    await expect(page.getByText(/no knowledge items yet/i)).toBeVisible();

    // "Add item" asks for the type first.
    await page.getByRole("link", { name: /add item/i }).click();
    await expect(page).toHaveURL(/knowledge\/new$/);
    await page.getByRole("link", { name: /^schedule$/i }).click();
    await expect(page).toHaveURL(/knowledge\/new\?type=schedule$/);

    // Weekly schedule: Monday at 07:30.
    await page.getByLabel(/^title/i).fill("Pool cleaning");
    await page.getByRole("checkbox", { name: /mon/i }).check();
    await page.getByLabel(/time 1/i).fill("07:30");
    await page.getByRole("button", { name: /create item/i }).click();
    await expect(page).toHaveURL(knowledgeUrl);
    await expect(page.getByText("Pool cleaning")).toBeVisible();
    await expect(page.getByText(/Mon · 07:30/)).toBeVisible();

    // A contact without phone/email/url shows an inline error.
    await page.goto(`${knowledgeUrl}/new?type=contact`);
    await page.getByLabel(/^title/i).fill("Cleaner");
    await page.getByLabel(/^name/i).fill("Ana");
    await page.getByRole("button", { name: /create item/i }).click();
    await expect(
      page.getByRole("alert").filter({
        hasText: /at least one of phone, email or website/i,
      }),
    ).toBeVisible();

    // Applying a template on a non-empty base shows the error.
    await page.goto(knowledgeUrl);
    await page.getByRole("button", { name: /^apartment$/i }).click();
    await expect(
      page.getByRole("alert").filter({
        hasText: /only be applied to an empty knowledge base/i,
      }),
    ).toBeVisible();
  });

  test("the check-in essentials checkbox saves and reloads", async ({
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo);
    await signInWithMagicLink(page, email);

    const knowledgeUrl = await createPropertyWithTemplate(page);
    await page.goto(`${knowledgeUrl}/new?type=rule`);

    await page.getByLabel(/^title/i).fill("Quiet hours");
    const checkbox = page.getByLabel(/check-in essentials/i);
    await expect(checkbox).not.toBeChecked();
    await checkbox.check();
    await page.getByRole("button", { name: /create item/i }).click();
    await expect(page).toHaveURL(knowledgeUrl);

    // Reload the edit form: the flag round-trips from the database.
    await page
      .getByRole("listitem")
      .filter({ hasText: "Quiet hours" })
      .getByRole("link", { name: /edit/i })
      .click();
    await expect(page.getByLabel(/check-in essentials/i)).toBeChecked();
  });

  test("admin B gets 404 on admin A's knowledge URL", async ({
    page,
  }, testInfo) => {
    const emailA = uniqueEmail(testInfo);
    await signInWithMagicLink(page, emailA);
    const knowledgeUrl = await createPropertyWithTemplate(page);

    // Sign admin A out so admin B can request a magic link.
    await page.goto("/admin");
    await page.getByRole("button", { name: /sign out|cerrar sesión/i }).click();
    await expect(page).toHaveURL(/\/admin\/sign-in$/);

    const emailB = uniqueEmail(testInfo);
    await signInWithMagicLink(page, emailB);
    await page.goto(knowledgeUrl);
    // notFound() streams inside <Suspense>, so the status can be 200;
    // assert the rendered not-found UI instead.
    await expect(
      page.getByText(/could not be found|404/i).first(),
    ).toBeVisible();
  });
});
