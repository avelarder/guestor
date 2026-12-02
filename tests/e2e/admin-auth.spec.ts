import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

function envOrDotEnv(key: string, fallback: string): string {
  if (process.env[key]) return process.env[key] as string;
  try {
    const match = readFileSync(".env.local", "utf8").match(
      new RegExp(`^${key}="?([^"\\n]+)"?`, "m"),
    );
    return match?.[1] ?? fallback;
  } catch {
    return fallback;
  }
}

const SUPABASE_URL = envOrDotEnv(
  "NEXT_PUBLIC_SUPABASE_URL",
  "http://127.0.0.1:54321",
);
const SERVICE_ROLE_KEY = envOrDotEnv("SUPABASE_SERVICE_ROLE_KEY", "");

type MailpitMessage = { ID: string; To: { Address: string }[] };

async function fetchMagicLink(email: string): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const list = (await (
      await fetch(`${MAILPIT_URL}/api/v1/messages?limit=50`)
    ).json()) as { messages: MailpitMessage[] };
    const message = list.messages.find((m) =>
      m.To.some((to) => to.Address === email),
    );
    if (message) {
      const full = (await (
        await fetch(`${MAILPIT_URL}/api/v1/message/${message.ID}`)
      ).json()) as { HTML?: string; Text?: string };
      const body = `${full.HTML ?? ""}\n${full.Text ?? ""}`;
      const match = body.match(
        /https?:\/\/[^\s"'<>]*\/auth\/v1\/verify[^\s"'<>]*/,
      );
      if (match) {
        return match[0].replace(/&amp;/g, "&");
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(
    `No magic link email for ${email} in Mailpit at ${MAILPIT_URL}`,
  );
}

async function signInWithMagicLink(page: Page, email: string, next?: string) {
  const url = next
    ? `/admin/sign-in?next=${encodeURIComponent(next)}`
    : "/admin/sign-in";
  await page.goto(url);
  await page.getByLabel(/email/i).fill(email);
  await page.getByRole("button", { name: /sign-in link|link/i }).click();
  await expect(page.getByRole("status")).toBeVisible();
  const link = await fetchMagicLink(email);
  await page.goto(link);
}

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
