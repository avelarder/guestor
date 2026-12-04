import { readFileSync } from "node:fs";

import { expect, type Page } from "@playwright/test";

export const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

export function envOrDotEnv(key: string, fallback: string): string {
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

export const SUPABASE_URL = envOrDotEnv(
  "NEXT_PUBLIC_SUPABASE_URL",
  "http://127.0.0.1:54321",
);
export const SERVICE_ROLE_KEY = envOrDotEnv("SUPABASE_SERVICE_ROLE_KEY", "");

// Direct Postgres access for seeds PostgREST cannot reach (Vault secrets).
export const DB_URL = envOrDotEnv(
  "DB_URL",
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
);

type MailpitMessage = { ID: string; To: { Address: string }[] };

export async function fetchMagicLink(email: string): Promise<string> {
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

export async function signInWithMagicLink(
  page: Page,
  email: string,
  next?: string,
) {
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

export function uniqueEmail(testInfo: { project: { name: string } }): string {
  return `e2e-${testInfo.project.name.replace(/\s+/g, "-").toLowerCase()}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}@test.local`;
}
