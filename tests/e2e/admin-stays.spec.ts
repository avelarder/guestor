import { expect, test, type Page } from "@playwright/test";

import { signInWithMagicLink, uniqueEmail } from "./helpers";

function isoDate(offsetDays: number): string {
  const date = new Date(Date.now() + offsetDays * 86_400_000);
  return date.toISOString().slice(0, 10);
}

async function createProperty(page: Page, name = "Casa Estancias") {
  await page.goto("/admin/properties/new");
  await page.getByLabel(/^name/i).fill(name);
  await page.getByRole("button", { name: /create/i }).click();
  await expect(page).toHaveURL(/\/admin\/properties\/[0-9a-f-]{36}$/);
  return page.url();
}

async function fillStayForm(
  page: Page,
  { checkIn, checkOut }: { checkIn: string; checkOut: string },
) {
  await page.getByLabel(/^check-in$/i).fill(checkIn);
  await page.getByLabel(/^check-out$/i).fill(checkOut);
}

test.describe("manual stays", () => {
  // Magic-link polling plus several navigations can exceed 30s on the
  // slower mobile-emulation project.
  test.setTimeout(120_000);

  test("create shows the code once; list, regenerate and revoke work", async ({
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo);
    await signInWithMagicLink(page, email);
    await createProperty(page);

    // The stays page is linked from the edit page and starts empty.
    await page.getByRole("link", { name: /^stays$/i }).click();
    await expect(page).toHaveURL(/\/stays$/, { timeout: 30_000 });
    await expect(page.getByText(/no stays yet/i)).toBeVisible();

    // Create a stay with a guest phone.
    await page.getByRole("link", { name: /new stay/i }).click();
    await expect(page).toHaveURL(/\/stays\/new$/, { timeout: 30_000 });
    await fillStayForm(page, {
      checkIn: isoDate(60),
      checkOut: isoDate(64),
    });
    await page.getByLabel(/guest name/i).fill("Ana");
    await page.getByLabel(/guest phone/i).fill("+34 600-123-456");
    await page.getByRole("button", { name: /create stay/i }).click();

    // The code appears once, with copy and WhatsApp actions.
    const codeText = await page.getByLabel(/guest access code/i).textContent();
    expect(codeText).toMatch(/^\d{6}$/);
    const whatsapp = page.getByRole("link", { name: /whatsapp/i });
    const href = await whatsapp.getAttribute("href");
    expect(href).toContain("https://wa.me/34600123456?text=");
    expect(decodeURIComponent(href ?? "")).toContain(codeText ?? "");

    // Done goes back to the list; the code is nowhere on it.
    await page.getByRole("link", { name: /done/i }).click();
    await expect(page).toHaveURL(/\/stays$/);
    await expect(page.getByText("Ana", { exact: true })).toBeVisible();
    await expect(page.getByText("Active")).toBeVisible();
    // The code must not appear in any visible element on the list.
    const codeMatches = page
      .getByText(codeText ?? "", { exact: true })
      .filter({ visible: true });
    expect(await codeMatches.count()).toBe(0);

    // Regenerate behind a confirmation yields a different code.
    await page.getByRole("button", { name: /new code/i }).click();
    await page.getByRole("button", { name: /yes, regenerate/i }).click();
    const dialog = page.getByRole("dialog", { name: /regenerate code/i });
    const newCodeText = await dialog
      .getByLabel(/guest access code/i)
      .textContent();
    expect(newCodeText).toMatch(/^\d{6}$/);
    expect(newCodeText).not.toBe(codeText);
    await page.getByRole("button", { name: /done/i }).click();

    // Revoke behind a confirmation cancels the stay and hides the actions.
    await page.getByRole("button", { name: /^revoke$/i }).click();
    await page.getByRole("button", { name: /yes, revoke/i }).click();
    await expect(page.getByText("Cancelled")).toBeVisible();
    await expect(page.getByRole("button", { name: /new code/i })).toHaveCount(
      0,
    );
  });

  test("check-out before check-in shows an inline error", async ({
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo);
    await signInWithMagicLink(page, email);
    const editUrl = await createProperty(page);
    await page.goto(`${editUrl}/stays/new`);

    await fillStayForm(page, {
      checkIn: isoDate(60),
      checkOut: isoDate(55),
    });
    await page.getByRole("button", { name: /create stay/i }).click();
    await expect(
      page.getByText(/check-out must be after check-in/i),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/stays\/new$/);
  });

  test("admin B gets 404 on admin A's stays URL", async ({
    page,
  }, testInfo) => {
    const emailA = uniqueEmail(testInfo);
    await signInWithMagicLink(page, emailA);
    const editUrl = await createProperty(page);
    const staysUrl = `${editUrl}/stays`;

    await page.goto("/admin");
    await page.getByRole("button", { name: /sign out|cerrar sesión/i }).click();
    await expect(page).toHaveURL(/\/admin\/sign-in$/);

    const emailB = uniqueEmail(testInfo);
    await signInWithMagicLink(page, emailB);
    await page.goto(staysUrl);
    // notFound() streams inside <Suspense>, so the status can be 200;
    // assert the rendered not-found UI instead.
    await expect(
      page.getByText(/could not be found|404/i).first(),
    ).toBeVisible();
  });
});
