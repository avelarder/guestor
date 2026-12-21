import { createHmac } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";

import { DB_URL, SERVICE_ROLE_KEY, SUPABASE_URL, uniqueEmail } from "./helpers";

// Must match playwright.config.ts webServer.env precedence.
const PEPPER = process.env.STAY_CODE_PEPPER ?? "e2e-only-stay-code-pepper";

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function hashCode(propertyId: string, code: string): string {
  return createHmac("sha256", PEPPER)
    .update(`${propertyId}:${code}`)
    .digest("hex");
}

function isoDays(offsetDays: number): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString();
}

type Seeded = {
  slug: string;
  name: string;
  code: string;
  wifiSsid: string;
  wifiPassword: string;
  ruleTitle: string;
  essentialTitle: string;
};

async function seed(
  testInfo: { project: { name: string } },
  { withWifi = true }: { withWifi?: boolean } = {},
): Promise<Seeded> {
  const email = uniqueEmail(testInfo);
  const { data: user, error: userError } = await supabase.auth.admin.createUser(
    { email, email_confirm: true },
  );
  if (userError) throw userError;

  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const name = `Casa Wizard ${unique}`;
  const slug = `e2e-w-${unique}`.toLowerCase();
  const wifiSsid = `E2E-WNET-${unique}`;
  const wifiPassword = `wiz-pass-${unique}`;
  const ruleTitle = `Quiet hours ${unique}`;
  const essentialTitle = `Keys in the lockbox ${unique}`;

  const { data: property, error: propertyError } = await supabase
    .from("properties")
    .insert({
      owner_id: user.user.id,
      slug,
      name,
      timezone: "UTC",
      default_locale: "en",
      wifi_ssid: withWifi ? wifiSsid : null,
      checkout_time: "11:00",
    })
    .select("id")
    .single();
  if (propertyError) throw propertyError;

  if (withWifi) {
    // PostgREST cannot reach vault.secrets, so the password is seeded over a
    // direct Postgres connection like pgTAP does.
    const pgClient = new pg.Client({ connectionString: DB_URL });
    await pgClient.connect();
    try {
      const { rows } = await pgClient.query(
        "select vault.create_secret($1, $2) as id",
        [wifiPassword, `property_wifi_${property.id}`],
      );
      await pgClient.query(
        "update public.properties set wifi_secret_id = $1 where id = $2",
        [rows[0].id, property.id],
      );
    } finally {
      await pgClient.end();
    }
  }

  const { error: itemsError } = await supabase.from("knowledge_items").insert([
    {
      property_id: property.id,
      type: "rule",
      title: ruleTitle,
      body_md: "No noise after 22:00.",
      data: {},
      visibility: "public",
      checkin_essential: false,
    },
    {
      property_id: property.id,
      type: "item_location",
      title: essentialTitle,
      body_md: "Code 4321.",
      data: { item: "Keys", location: "Lockbox by the door" },
      visibility: "public",
      checkin_essential: true,
    },
  ]);
  if (itemsError) throw itemsError;

  const code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
  const { error: stayError } = await supabase.from("stays").insert({
    property_id: property.id,
    check_in: isoDays(-1),
    check_out: isoDays(3),
    code_hash: hashCode(property.id, code),
    status: "active",
  });
  if (stayError) throw stayError;

  return {
    slug,
    name,
    code,
    wifiSsid,
    wifiPassword,
    ruleTitle,
    essentialTitle,
  };
}

async function unlock(page: Page, slug: string, code: string) {
  await page.goto(`/${slug}`);
  const submit = page.getByRole("button", { name: /unlock|abrir/i });
  await expect(submit).toBeEnabled();
  await page.getByLabel(/stay code|código/i).fill(code);
  await submit.click();
  // The /welcome → first-pending-step hop is a streamed redirect; cold dev
  // compiles under parallel workers can exceed the default 5 s.
  await expect(page).toHaveURL(new RegExp(`/${slug}/welcome/`), {
    timeout: 30_000,
  });
}

const continueCard = (page: Page) =>
  page.getByRole("link", {
    name: /continue welcome guide|continuar|continuer|fortsetzen|continuar|continua/i,
  });

test.describe("guest onboarding wizard", () => {
  test.setTimeout(120_000);

  test("full flow: wifi → rules → essentials → landing without resume card", async ({
    page,
    context,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    try {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    } catch {
      await context.grantPermissions(["clipboard-read"]).catch(() => {});
    }

    await unlock(page, seeded.slug, seeded.code);
    await expect(page).toHaveURL(`/${seeded.slug}/welcome/wifi`);

    // Step chrome: progress, no back on the first step, skip present.
    await expect(page.getByText(/step 1 of 3/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /^back$/i })).toBeHidden();
    await expect(page.getByRole("button", { name: /^skip$/i })).toBeVisible();

    // Wi-Fi step content.
    await expect(page.getByText(seeded.wifiSsid)).toBeVisible();
    await expect(
      page.getByRole("img", {
        name: new RegExp(seeded.wifiSsid, "i"),
      }),
    ).toBeVisible();
    await expect(
      page.getByText(/cannot join wi-fi automatically/i),
    ).toBeVisible();
    await expect(page.getByText(/printed wi-fi qr/i)).toBeVisible();
    await expect(page.getByText(seeded.wifiPassword)).toBeHidden();

    // Copy shows feedback.
    await page
      .getByRole("button", {
        name: /^copy$|^copiar$|^copier$|^kopieren$|^copia$/i,
      })
      .click();
    await expect(
      page.getByText(
        /copied|copiado|copié|kopiert|copiato|copy not available|copie indisponible|kopieren nicht verfügbar|cópia indisponível|copia non disponibile/i,
      ),
    ).toBeVisible();

    // Next → rules.
    await page.getByRole("button", { name: /^next$/i }).click();
    await expect(page).toHaveURL(`/${seeded.slug}/welcome/rules`);
    await expect(page.getByText(/step 2 of 3/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /^back$/i })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: new RegExp(seeded.ruleTitle) }),
    ).toBeVisible();

    // Acknowledge → essentials.
    await page.getByRole("button", { name: /read the house rules/i }).click();
    await expect(page).toHaveURL(`/${seeded.slug}/welcome/essentials`);
    await expect(page.getByText(/step 3 of 3/i)).toBeVisible();
    await expect(page.getByText(/11:00/)).toBeVisible();
    await expect(
      page.getByRole("heading", { name: new RegExp(seeded.essentialTitle) }),
    ).toBeVisible();

    // Finish → landing, no resume card.
    await page.getByRole("button", { name: /^finish$/i }).click();
    await expect(page).toHaveURL(`/${seeded.slug}`);
    await expect(
      page.getByRole("heading", { name: seeded.name }),
    ).toBeVisible();
    await expect(continueCard(page)).toBeHidden();

    // Review mode: /welcome restarts at the first step.
    await page.goto(`/${seeded.slug}/welcome`);
    await expect(page).toHaveURL(`/${seeded.slug}/welcome/wifi`);
  });

  test("skip/resume: landing card links back to the first pending step", async ({
    page,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);

    // Complete wifi, then skip on rules.
    await page.getByRole("button", { name: /^next$/i }).click();
    await expect(page).toHaveURL(`/${seeded.slug}/welcome/rules`);
    await page.getByRole("button", { name: /^skip$/i }).click();

    await expect(page).toHaveURL(`/${seeded.slug}`);
    await expect(continueCard(page)).toBeVisible();

    // Progress survives reloads.
    await page.reload();
    await expect(continueCard(page)).toBeVisible();

    await continueCard(page).click();
    await expect(page).toHaveURL(`/${seeded.slug}/welcome/rules`);
  });

  test("a property without an SSID starts at rules", async ({
    page,
  }, testInfo) => {
    const seeded = await seed(testInfo, { withWifi: false });
    await unlock(page, seeded.slug, seeded.code);
    await expect(page).toHaveURL(`/${seeded.slug}/welcome/rules`);
    await expect(page.getByText(/step 1 of 2/i)).toBeVisible();
    // The wifi step is not applicable: direct navigation 404s.
    await page.goto(`/${seeded.slug}/welcome/wifi`);
    await expect(
      page.getByText(/could not be found|404/i).first(),
    ).toBeVisible();
  });

  test("unauthenticated welcome routes redirect to the teaser without the password", async ({
    page,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    const response = await page.request.get(`/${seeded.slug}/welcome/wifi`, {
      maxRedirects: 5,
    });
    const html = await response.text();
    expect(response.url()).toContain(`/${seeded.slug}`);
    expect(html).not.toContain(seeded.wifiPassword);
    expect(html).not.toContain(seeded.wifiSsid);

    await page.goto(`/${seeded.slug}/welcome`);
    await expect(page.getByLabel(/stay code|código/i)).toBeVisible();
  });

  test("an unknown step returns 404", async ({ page }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);
    await page.goto(`/${seeded.slug}/welcome/bogus`);
    await expect(
      page.getByText(/could not be found|404/i).first(),
    ).toBeVisible();
  });
});
