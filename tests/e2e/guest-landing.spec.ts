import { createHmac } from "node:crypto";

import { expect, test } from "@playwright/test";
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
  stayId: string;
  propertyId: string;
  wifiSsid: string;
  wifiPassword: string;
  insideSectionId: string;
  insideSectionName: string;
  outsideSectionName: string;
  secondInsideName: string;
  instructionTitle: string;
  insideItemTitle: string;
  outsideItemTitle: string;
  unsectionedTitle: string;
  scheduleTitle: string;
  emergencyTitle: string;
  emergencyPhone: string;
  otherSlug: string;
  otherSectionId: string;
  otherTitle: string;
};

// Property A: wifi + password, two inside + one outside section, items of
// several types, one schedule, one emergency, one unsectioned item.
// Property B: used to prove tenant isolation.
async function seed(testInfo: { project: { name: string } }): Promise<Seeded> {
  const email = uniqueEmail(testInfo);
  const { data: user, error: userError } = await supabase.auth.admin.createUser(
    { email, email_confirm: true },
  );
  if (userError) throw userError;

  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const name = `Casa Landing ${unique}`;
  const slug = `e2e-l-${unique}`.toLowerCase();
  const otherSlug = `e2e-o-${unique}`.toLowerCase();
  const wifiSsid = `E2E-NET-${unique}`;
  const wifiPassword = `wifi-pass-${unique}`;

  const { data: propertyA, error: propertyError } = await supabase
    .from("properties")
    .insert({
      owner_id: user.user.id,
      slug,
      name,
      timezone: "UTC",
      default_locale: "en",
      wifi_ssid: wifiSsid,
      checkout_time: "11:00",
    })
    .select("id")
    .single();
  if (propertyError) throw propertyError;

  const { data: propertyB, error: propertyBError } = await supabase
    .from("properties")
    .insert({
      owner_id: user.user.id,
      slug: otherSlug,
      name: `Casa Other ${unique}`,
      timezone: "UTC",
      default_locale: "en",
    })
    .select("id")
    .single();
  if (propertyBError) throw propertyBError;

  // PostgREST cannot reach vault.secrets, so the password is seeded over a
  // direct Postgres connection like pgTAP does.
  const pgClient = new pg.Client({ connectionString: DB_URL });
  await pgClient.connect();
  try {
    const { rows } = await pgClient.query(
      "select vault.create_secret($1, $2) as id",
      [wifiPassword, `property_wifi_${propertyA.id}`],
    );
    await pgClient.query(
      "update public.properties set wifi_secret_id = $1 where id = $2",
      [rows[0].id, propertyA.id],
    );
  } finally {
    await pgClient.end();
  }

  const sections = await Promise.all(
    [
      {
        name: `Kitchen ${unique}`,
        icon: "cooking-pot",
        kind: "inside",
        position: 1,
      },
      {
        name: `Bedroom ${unique}`,
        icon: "bed-double",
        kind: "inside",
        position: 2,
      },
      { name: `Garden ${unique}`, icon: "trees", kind: "outside", position: 1 },
    ].map(async (s) => {
      const { data, error } = await supabase
        .from("sections")
        .insert({ property_id: propertyA.id, ...s })
        .select("id")
        .single();
      if (error) throw error;
      return { ...s, id: data.id as string };
    }),
  );
  const [kitchen, bedroom, garden] = sections;
  if (!kitchen || !bedroom || !garden) {
    throw new Error("expected three seeded sections");
  }

  const { data: otherSection, error: otherSectionError } = await supabase
    .from("sections")
    .insert({
      property_id: propertyB.id,
      name: `Other section ${unique}`,
      icon: "house",
      kind: "inside",
      position: 1,
    })
    .select("id")
    .single();
  if (otherSectionError) throw otherSectionError;

  const otherTitle = `B-ITEM-${unique}`;
  const instructionTitle = `Lock the door ${unique}`;
  const insideItemTitle = `Extra blankets ${unique}`;
  const outsideItemTitle = `Pool rules ${unique}`;
  const unsectionedTitle = `General tip ${unique}`;
  const scheduleTitle = `Trash day ${unique}`;
  const emergencyTitle = `Emergency number ${unique}`;
  const emergencyPhone = "+34123456789";

  const items = [
    {
      property_id: propertyA.id,
      section_id: kitchen.id,
      type: "instruction",
      title: instructionTitle,
      body_md: "Turn the key twice.",
      data: { steps: ["Close the door", "Turn the key"] },
      visibility: "public",
    },
    {
      property_id: propertyA.id,
      section_id: bedroom.id,
      type: "item_location",
      title: insideItemTitle,
      body_md: "",
      data: { item: "Blankets", location: "Top shelf" },
      visibility: "public",
    },
    {
      property_id: propertyA.id,
      section_id: garden.id,
      type: "rule",
      title: outsideItemTitle,
      body_md: "No diving.",
      data: {},
      visibility: "public",
    },
    {
      property_id: propertyA.id,
      section_id: null,
      type: "faq",
      title: unsectionedTitle,
      body_md: "Answer body.",
      data: {},
      visibility: "public",
    },
    {
      property_id: propertyA.id,
      section_id: null,
      type: "schedule",
      title: scheduleTitle,
      body_md: "",
      data: {},
      schedule: {
        freq: "weekly",
        by_day: ["MO", "WE", "FR"],
        times: ["08:00"],
      },
      visibility: "public",
    },
    {
      property_id: propertyA.id,
      section_id: null,
      type: "emergency",
      title: emergencyTitle,
      body_md: "",
      data: { phone: emergencyPhone, address: "Calle Mayor 1" },
      visibility: "public",
    },
    {
      property_id: propertyB.id,
      section_id: otherSection.id,
      type: "faq",
      title: otherTitle,
      body_md: `body ${otherTitle}`,
      data: {},
      visibility: "public",
    },
  ];
  const { error: itemsError } = await supabase
    .from("knowledge_items")
    .insert(items);
  if (itemsError) throw itemsError;

  const code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
  const { data: stay, error: stayError } = await supabase
    .from("stays")
    .insert({
      property_id: propertyA.id,
      check_in: isoDays(-1),
      check_out: isoDays(3),
      code_hash: hashCode(propertyA.id, code),
      status: "active",
    })
    .select("id")
    .single();
  if (stayError) throw stayError;

  return {
    slug,
    name,
    code,
    stayId: stay.id,
    propertyId: propertyA.id,
    wifiSsid,
    wifiPassword,
    insideSectionId: kitchen.id,
    insideSectionName: kitchen.name,
    outsideSectionName: garden.name,
    secondInsideName: bedroom.name,
    instructionTitle,
    insideItemTitle,
    outsideItemTitle,
    unsectionedTitle,
    scheduleTitle,
    emergencyTitle,
    emergencyPhone,
    otherSlug,
    otherSectionId: otherSection.id,
    otherTitle,
  };
}

async function unlock(
  page: import("@playwright/test").Page,
  slug: string,
  code: string,
) {
  await page.goto(`/${slug}`);
  const submit = page.getByRole("button", { name: /unlock|abrir/i });
  await expect(submit).toBeEnabled();
  await page.getByLabel(/stay code|código/i).fill(code);
  await submit.click();
  // The stay code now leads into the welcome wizard (#17); tests that need
  // the landing page skip past it here.
  await expect(page).toHaveURL(new RegExp(`/${slug}/welcome/`), {
    timeout: 30_000,
  });
  await page.goto(`/${slug}`);
  await expect(
    page.getByText(/check-out|salida|départ/i).first(),
  ).toBeVisible();
}

async function expectNoHorizontalOverflow(
  page: import("@playwright/test").Page,
) {
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(fits).toBe(true);
}

test.describe("guest landing and section pages", () => {
  test.setTimeout(120_000);

  test("landing shows name, tiles, ordered sections and placeholders", async ({
    page,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);

    await expect(
      page.getByRole("heading", { name: seeded.name }),
    ).toBeVisible();

    // Quick tiles.
    await expect(page.getByText(seeded.wifiSsid)).toBeVisible();
    await expect(
      page.getByText(new RegExp(seeded.scheduleTitle.slice(0, 20), "i")),
    ).toBeVisible();
    await expect(
      page
        .getByText(
          /emergency|emergencias|urgences|notfall|emergência|emergenze/i,
        )
        .first(),
    ).toBeVisible();

    // Section grid: inside before outside, links to section pages.
    const kitchen = page.getByRole("link", {
      name: new RegExp(seeded.insideSectionName),
    });
    const bedroom = page.getByRole("link", {
      name: new RegExp(seeded.secondInsideName),
    });
    const garden = page.getByRole("link", {
      name: new RegExp(seeded.outsideSectionName),
    });
    await expect(kitchen).toBeVisible();
    await expect(kitchen).toHaveAttribute(
      "href",
      `/${seeded.slug}/sections/${seeded.insideSectionId}`,
    );
    const boxes = await Promise.all(
      [kitchen, bedroom, garden].map((l) => l.boundingBox()),
    );
    expect(boxes[0]!.y).toBeLessThanOrEqual(boxes[1]!.y);
    expect(boxes[1]!.y).toBeLessThanOrEqual(boxes[2]!.y);

    // General info card for unsectioned items.
    await expect(
      page.getByRole("link", {
        name: /general info|información general|infos générales|allgemeine infos|informação geral|informazioni generali/i,
      }),
    ).toBeVisible();

    // Disabled placeholders labelled "coming soon" (host chat + feedback;
    // the ask bar is a live link since issue #20).
    const placeholders = page.getByText(
      /coming soon|próximamente|bientôt disponible|demnächst|em breve|prossimamente/i,
    );
    expect(await placeholders.count()).toBeGreaterThanOrEqual(2);
    const disabled = page.locator("button:disabled");
    expect(await disabled.count()).toBeGreaterThanOrEqual(2);

    // None of property B's content leaks.
    await expect(page.getByText(seeded.otherTitle)).toBeHidden();

    await expectNoHorizontalOverflow(page);
  });

  test("wifi page reveals and copies the password", async ({
    page,
    context,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    // WebKit does not know "clipboard-write"; ignore unsupported grants.
    try {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    } catch {
      await context.grantPermissions(["clipboard-read"]).catch(() => {});
    }
    await unlock(page, seeded.slug, seeded.code);
    await page.goto(`/${seeded.slug}/wifi`);

    await expect(page.getByText(seeded.wifiSsid)).toBeVisible();
    await expect(page.getByText(seeded.wifiPassword)).toBeHidden();

    await page
      .getByRole("button", { name: /show|mostrar|afficher|anzeigen|mostra/i })
      .click();
    await expect(page.getByText(seeded.wifiPassword)).toBeVisible();

    await page
      .getByRole("button", {
        name: /^copy$|^copiar$|^copier$|^kopieren$|^copia$/i,
      })
      .click();
    // Either "Copied" feedback or the fallback message when the Clipboard
    // API is unavailable in this browser.
    await expect(
      page.getByText(
        /copied|copiado|copié|kopiert|copiato|copy not available|no se puede copiar|copie indisponible|kopieren nicht verfügbar|cópia indisponível|copia non disponibile/i,
      ),
    ).toBeVisible();
    if (testInfo.project.name === "Pixel 7") {
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        seeded.wifiPassword,
      );
    }
  });

  test("schedules and emergency pages list the right items", async ({
    page,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);

    await page.goto(`/${seeded.slug}/schedules`);
    await expect(
      page.getByRole("heading", { name: new RegExp(seeded.scheduleTitle) }),
    ).toBeVisible();
    await expect(
      page.getByText(/next|próximo|prochain|nächster/i),
    ).toBeVisible();
    await expect(page.getByText(seeded.instructionTitle)).toBeHidden();

    await page.goto(`/${seeded.slug}/emergency`);
    await expect(
      page.getByRole("heading", { name: new RegExp(seeded.emergencyTitle) }),
    ).toBeVisible();
    const tel = page.locator(`a[href="tel:${seeded.emergencyPhone}"]`);
    await expect(tel).toBeVisible();
    await expect(page.getByText("Calle Mayor 1")).toBeVisible();

    await expectNoHorizontalOverflow(page);
  });

  test("section page shows only its cards; general page lists unsectioned", async ({
    page,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);

    await page.goto(`/${seeded.slug}/sections/${seeded.insideSectionId}`);
    await expect(
      page.getByRole("heading", { name: new RegExp(seeded.insideSectionName) }),
    ).toBeVisible();
    // Instruction card renders numbered steps.
    await expect(page.getByText(seeded.instructionTitle)).toBeVisible();
    await expect(page.getByText("Close the door")).toBeVisible();
    // Other sections' items stay hidden.
    await expect(page.getByText(seeded.insideItemTitle)).toBeHidden();
    await expect(page.getByText(seeded.outsideItemTitle)).toBeHidden();
    await expect(page.getByText(seeded.otherTitle)).toBeHidden();
    // "Ask about this room" placeholder is present and disabled.
    await expect(
      page.getByText(
        /ask about this room|pregunta sobre esta estancia|question sur cette pièce|frage zu diesem raum|perguntar sobre este espaço|chiedi di questa stanza/i,
      ),
    ).toBeVisible();

    // Back link returns to the landing.
    await page
      .getByRole("link", {
        name: /back|volver|retour|zurück|voltar|indietro/i,
      })
      .click();
    await expect(
      page.getByRole("heading", { name: seeded.name }),
    ).toBeVisible();

    await page.goto(`/${seeded.slug}/general`);
    await expect(page.getByText(seeded.unsectionedTitle)).toBeVisible();
    await expect(page.getByText(seeded.scheduleTitle)).toBeVisible();
    await expect(page.getByText(seeded.instructionTitle)).toBeHidden();
  });

  test("foreign or malformed section ids return 404; revoked session redirects", async ({
    page,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);

    // Another property's section id under A's slug → 404.
    await page.goto(`/${seeded.slug}/sections/${seeded.otherSectionId}`);
    await expect(
      page.getByText(/could not be found|404/i).first(),
    ).toBeVisible();

    // Malformed id → 404.
    await page.goto(`/${seeded.slug}/sections/not-a-uuid`);
    await expect(
      page.getByText(/could not be found|404/i).first(),
    ).toBeVisible();

    // Revoke the session: landing falls back to the teaser and sub-routes
    // redirect to /{slug}.
    const { error } = await supabase
      .from("guest_sessions")
      .update({ revoked_at: new Date().toISOString() })
      .eq("stay_id", seeded.stayId)
      .is("revoked_at", null);
    expect(error).toBeNull();

    await page.goto(`/${seeded.slug}/sections/${seeded.insideSectionId}`);
    await page.waitForURL(new RegExp(`/${seeded.slug}$`));
    await expect(page.getByLabel(/stay code|código/i)).toBeVisible();

    await page.goto(`/${seeded.slug}`);
    await expect(page.getByLabel(/stay code|código/i)).toBeVisible();
  });

  test("dark mode follows prefers-color-scheme", async ({ page }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);

    const lightBg = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForFunction(
      (before) => getComputedStyle(document.body).backgroundColor !== before,
      lightBg,
    );
    const darkBg = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    expect(darkBg).not.toBe(lightBg);
  });
});
