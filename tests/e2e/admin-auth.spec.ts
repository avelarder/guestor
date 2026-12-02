import { expect, test } from "@playwright/test";

import {
  fetchMagicLink,
  SERVICE_ROLE_KEY,
  signInWithMagicLink,
  SUPABASE_URL,
} from "./helpers";

test.describe("admin auth", () => {
  test("redirects unauthenticated admin requests to sign-in", async ({
    page,
  }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/sign-in\?next=%2Fadmin$/);

    await page.goto("/admin/profile");
    await expect(page).toHaveURL(/\/admin\/sign-in\?next=%2Fadmin%2Fprofile$/);
  });

  test("shows a field error for an invalid email and sends nothing", async ({
    page,
  }) => {
    await page.goto("/admin/sign-in");
    await page.getByLabel(/email/i).fill("not-an-email");
    // Bypass native validation to assert the server-side error path.
    await page.evaluate(() => {
      document.querySelector("form")?.setAttribute("novalidate", "novalidate");
    });
    await page.getByRole("button", { name: /link/i }).first().click();
    await expect(page.locator("#email-error")).toBeVisible();
  });

  test("magic link signs in, honours next, and shows the profile banner", async ({
    page,
  }, testInfo) => {
    const email = `e2e-${testInfo.project.name.replace(/\s+/g, "-").toLowerCase()}-${Date.now()}@test.local`;

    await page.goto("/admin/profile");
    await expect(page).toHaveURL(/\/admin\/sign-in\?next=/);

    await page.getByLabel(/email/i).fill(email);
    await page.getByRole("button", { name: /link/i }).first().click();
    await expect(page.getByRole("status")).toBeVisible();

    const link = await fetchMagicLink(email);
    await page.goto(link);
    await expect(page).toHaveURL(/\/admin\/profile$/);

    await page.goto("/admin");
    await expect(page.getByRole("link", { name: /profile/i })).toBeVisible();

    await page.goto("/admin/sign-in");
    await expect(page).toHaveURL(/\/admin$/);
  });

  test("profile edit validates and persists; sign out ends the session", async ({
    page,
  }, testInfo) => {
    const email = `e2e-${testInfo.project.name.replace(/\s+/g, "-").toLowerCase()}-${Date.now()}@test.local`;
    await signInWithMagicLink(page, email);
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto("/admin/profile");
    await page.getByLabel(/name/i).fill("E2E Admin");
    await page.getByLabel(/phone/i).fill("123");
    await page.getByRole("button", { name: /save/i }).click();
    await expect(
      page.getByText(/valid phone number|gültige|válido|valide|valido/i),
    ).toBeVisible();

    await page.getByLabel(/phone/i).fill("+34 600-111-222");
    await page.getByRole("button", { name: /save/i }).click();
    await expect(page.getByRole("status")).toBeVisible();

    await page.reload();
    await expect(page.getByLabel(/name/i)).toHaveValue("E2E Admin");
    await expect(page.getByLabel(/phone/i)).toHaveValue("+34600111222");

    await page.goto("/admin");
    await expect(
      page.getByRole("link", { name: /complete|profil|perfil/i }),
    ).toHaveCount(0);

    await page
      .getByRole("button", {
        name: /sign out|cerrar|déconnecter|abmelden|sessão|esci/i,
      })
      .click();
    await expect(page).toHaveURL(/\/admin\/sign-in$/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/sign-in\?next=%2Fadmin$/);
  });

  test("a tampered callback code shows link_invalid", async ({ page }) => {
    await page.goto("/admin/auth/callback?code=bogus");
    await expect(page).toHaveURL(/\/admin\/sign-in\?error=link_invalid$/);
    await expect(page.locator("p[role=alert]")).toBeVisible();
  });

  test("a soft-deleted admin is signed out and lands on account_disabled", async ({
    page,
  }, testInfo) => {
    const email = `e2e-${testInfo.project.name.replace(/\s+/g, "-").toLowerCase()}-${Date.now()}@test.local`;
    await signInWithMagicLink(page, email);
    await expect(page).toHaveURL(/\/admin$/);

    const serviceHeaders = {
      apikey: SERVICE_ROLE_KEY,
      authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      "content-type": "application/json",
    };
    const users = (await (
      await fetch(`${SUPABASE_URL}/auth/v1/admin/users?per_page=200`, {
        headers: serviceHeaders,
      })
    ).json()) as { users: { id: string; email?: string }[] };
    const user = users.users.find((u) => u.email === email);
    expect(user).toBeTruthy();

    const patch = await fetch(
      `${SUPABASE_URL}/rest/v1/admins?id=eq.${user!.id}`,
      {
        method: "PATCH",
        headers: serviceHeaders,
        body: JSON.stringify({ deleted_at: new Date().toISOString() }),
      },
    );
    expect(patch.status).toBeLessThan(300);

    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/sign-in\?error=account_disabled$/, {
      timeout: 15000,
    });
    await expect(page.locator("p[role=alert]")).toBeVisible();

    // The session cookies must be gone: /admin bounces back to sign-in.
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/sign-in\?next=%2Fadmin$/);
  });
});
