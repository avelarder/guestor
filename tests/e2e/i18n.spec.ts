import { expect, test } from "@playwright/test";

test.describe("supported browser locale", () => {
  test.use({ locale: "es-ES" });

  test("shows Spanish strings and html lang", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Guía del huésped" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Comenzar" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
  });
});

test.describe("unsupported browser locale", () => {
  test.use({ locale: "ja-JP" });

  test("falls back to English", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Guest Onboarding" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });
});

test.describe("language switcher", () => {
  test("switches to German, sets the cookie, and persists", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Guest Onboarding" }),
    ).toBeVisible();

    await page.getByRole("combobox").selectOption("de");

    await expect(
      page.getByRole("heading", { name: "Gäste-Onboarding" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "de");

    const cookies = await context.cookies();
    const localeCookie = cookies.find((c) => c.name === "NEXT_LOCALE");
    expect(localeCookie?.value).toBe("de");

    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Gäste-Onboarding" }),
    ).toBeVisible();
  });
});
