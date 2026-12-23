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
  code: string;
  propertyId: string;
  sectionId: string;
  sectionName: string;
  screwdriverTitle: string;
  routerTitle: string;
  routerModel: string;
  mediaCaption: string;
};

// Search-mode e2e: no OPENAI_API_KEY reaches the dev server, so the ask
// endpoint answers from full-text retrieval. Items, a published photo and
// their chunks are seeded directly (chunks via DB_URL like pgTAP seeds
// them — the embedding column stays null).
async function seed(testInfo: { project: { name: string } }): Promise<Seeded> {
  const email = uniqueEmail(testInfo);
  const { data: user, error: userError } = await supabase.auth.admin.createUser(
    { email, email_confirm: true },
  );
  if (userError) throw userError;

  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const slug = `e2e-ask-${unique}`.toLowerCase();
  const sectionName = `Kitchen ${unique}`;
  const screwdriverTitle = `Screwdriver ${unique}`;
  const routerTitle = `Router ${unique}`;
  const mediaCaption = `Drawer photo ${unique}`;

  const { data: property, error: propertyError } = await supabase
    .from("properties")
    .insert({
      owner_id: user.user.id,
      slug,
      name: `Casa Ask ${unique}`,
      timezone: "UTC",
      default_locale: "en",
    })
    .select("id")
    .single();
  if (propertyError) throw propertyError;

  const { data: section, error: sectionError } = await supabase
    .from("sections")
    .insert({
      property_id: property.id,
      name: sectionName,
      icon: "cooking-pot",
      kind: "inside",
      position: 1,
    })
    .select("id")
    .single();
  if (sectionError) throw sectionError;

  const jpeg = Buffer.from(
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQBAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhADEAAAAT8n/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AqA//2Q==",
    "base64",
  );
  const imagePath = `${property.id}/${section.id}/${crypto.randomUUID()}.jpg`;
  const { error: uploadError } = await supabase.storage
    .from("media")
    .upload(imagePath, jpeg, { contentType: "image/jpeg" });
  if (uploadError) throw uploadError;

  const { data: media, error: mediaError } = await supabase
    .from("media_assets")
    .insert({
      property_id: property.id,
      section_id: section.id,
      kind: "image",
      status: "published",
      storage_path: imagePath,
      caption: mediaCaption,
      alt: `screwdriver in the drawer ${unique}`,
      width: 64,
      height: 48,
    })
    .select("id")
    .single();
  if (mediaError) throw mediaError;

  const { data: screwdriver, error: itemError } = await supabase
    .from("knowledge_items")
    .insert([
      {
        property_id: property.id,
        section_id: section.id,
        type: "item_location",
        title: screwdriverTitle,
        body_md: "",
        data: { item: "screwdriver", location: "the kitchen drawer" },
        visibility: "public",
      },
      {
        property_id: property.id,
        section_id: section.id,
        type: "appliance",
        title: routerTitle,
        body_md: "",
        data: {
          name: "Router",
          brand: "NetCo",
          model: `AX-${unique}`,
        },
        visibility: "public",
      },
    ])
    .select("id, title");
  if (itemError) throw itemError;
  const screwdriverId = screwdriver!.find(
    (i) => i.title === screwdriverTitle,
  )!.id;
  const routerId = screwdriver!.find((i) => i.title === routerTitle)!.id;

  const code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
  const { error: stayError } = await supabase.from("stays").insert({
    property_id: property.id,
    check_in: isoDays(-1),
    check_out: isoDays(3),
    code_hash: hashCode(property.id, code),
    status: "active",
  });
  if (stayError) throw stayError;

  const pgClient = new pg.Client({ connectionString: DB_URL });
  await pgClient.connect();
  try {
    await pgClient.query(
      `insert into public.knowledge_chunks
         (property_id, source_type, source_id, chunk_index, content, content_hash, embedding, visibility)
       values
         ($1, 'item', $2, 0, $4, $5, null, 'public'),
         ($1, 'item', $3, 0, $6, $7, null, 'public'),
         ($1, 'media', $8, 0, $9, $10, null, 'stay_only')`,
      [
        property.id,
        screwdriverId,
        routerId,
        `${sectionName} › ${screwdriverTitle}\n\nItem: screwdriver Location: the kitchen drawer`,
        `hash-sd-${unique}`,
        `${sectionName} › ${routerTitle}\n\nAppliance: Router Model: AX-${unique}`,
        `hash-rt-${unique}`,
        media.id,
        `${sectionName} › Photo\n\n${mediaCaption} showing the screwdriver`,
        `hash-md-${unique}`,
      ],
    );
  } finally {
    await pgClient.end();
  }

  return {
    slug,
    code,
    propertyId: property.id,
    sectionId: section.id,
    sectionName,
    screwdriverTitle,
    routerTitle,
    routerModel: `AX-${unique}`,
    mediaCaption,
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
  await expect(page).toHaveURL(new RegExp(`/${slug}/welcome/`), {
    timeout: 30_000,
  });
  await page.goto(`/${slug}`);
  await expect(
    page.getByText(/check-out|salida|départ/i).first(),
  ).toBeVisible();
}

test.describe("guest ask-me-anything (search mode)", () => {
  test.setTimeout(120_000);

  test("ask bar answers with a citation and the photo", async ({
    page,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);

    await page.getByRole("link", { name: /ask me anything/i }).click();
    await expect(page).toHaveURL(new RegExp(`/${seeded.slug}/ask`));

    const ask = page.getByRole("button", { name: /send|enviar|envoyer/i });
    await expect(ask).toBeEnabled();
    await page
      .getByPlaceholder(/ask about your stay/i)
      .fill("Where is the screwdriver?");
    await ask.click();

    await expect(
      page.getByText(/here is what i found in the guide/i),
    ).toBeVisible({ timeout: 30_000 });
    // Citation links back to the section page.
    const citation = page.getByRole("link", {
      name: seeded.screwdriverTitle,
    });
    await expect(citation).toBeVisible();
    await expect(citation).toHaveAttribute(
      "href",
      `/${seeded.slug}/sections/${seeded.sectionId}`,
    );
    // The cited photo renders inline.
    await expect(
      page.getByRole("img", { name: new RegExp("screwdriver", "i") }),
    ).toBeVisible();
  });

  test("finds the router model by exact name", async ({ page }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);

    await page.goto(`/${seeded.slug}/ask`);
    const ask = page.getByRole("button", { name: /send/i });
    await expect(ask).toBeEnabled();
    await page
      .getByPlaceholder(/ask about your stay/i)
      .fill(`Do you have the ${seeded.routerModel} manual?`);
    await ask.click();
    await expect(
      page.getByText(/here is what i found in the guide/i),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("link", { name: seeded.routerTitle }),
    ).toBeVisible();
  });

  test("web answers show the badge, disclaimer and external citations", async ({
    page,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);

    const ndjson =
      [
        { type: "start", conversationId: "conv-e2e" },
        { type: "delta", text: "It is sunny " },
        { type: "delta", text: "in Lisboa." },
        {
          type: "final",
          answer: "It is sunny in Lisboa.",
          citations: [
            {
              sourceType: "web",
              title: "Weather",
              url: "https://weather.example.com/lisboa",
            },
          ],
          media: [],
          confidence: null,
          needsHost: false,
          mode: "web",
        },
      ]
        .map((event) => JSON.stringify(event))
        .join("\n") + "\n";
    await page.route("**/api/ask", (route) =>
      route.fulfill({
        status: 200,
        headers: { "content-type": "application/x-ndjson" },
        body: ndjson,
      }),
    );

    await page.goto(`/${seeded.slug}/ask`);
    const ask = page.getByRole("button", { name: /send/i });
    await expect(ask).toBeEnabled();
    await page
      .getByPlaceholder(/ask about your stay/i)
      .fill("What is the weather?");
    await ask.click();

    await expect(page.getByText("From the web", { exact: true })).toBeVisible();
    await expect(page.getByText(/comes from the web/i)).toBeVisible();
    await expect(page.getByText("It is sunny in Lisboa.")).toBeVisible();
    const citation = page.getByRole("link", { name: /Weather/ });
    await expect(citation).toBeVisible();
    await expect(citation).toHaveAttribute(
      "href",
      "https://weather.example.com/lisboa",
    );
    await expect(citation).toHaveAttribute("target", "_blank");
    await expect(page.getByText("weather.example.com")).toBeVisible();
  });

  test("reset clears a streamed guide answer before the web answer", async ({
    page,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);

    const ndjson =
      [
        { type: "start", conversationId: "conv-e2e" },
        { type: "delta", text: "Maybe try the fusebox." },
        { type: "reset" },
        { type: "delta", text: "Ask your host about the fusebox." },
        {
          type: "final",
          answer: "Ask your host about the fusebox.",
          citations: [],
          media: [],
          confidence: null,
          needsHost: true,
          mode: "web",
        },
      ]
        .map((event) => JSON.stringify(event))
        .join("\n") + "\n";
    await page.route("**/api/ask", (route) =>
      route.fulfill({
        status: 200,
        headers: { "content-type": "application/x-ndjson" },
        body: ndjson,
      }),
    );

    await page.goto(`/${seeded.slug}/ask`);
    const ask = page.getByRole("button", { name: /send/i });
    await expect(ask).toBeEnabled();
    await page
      .getByPlaceholder(/ask about your stay/i)
      .fill("Where is the fusebox?");
    await ask.click();

    await expect(
      page.getByText("Ask your host about the fusebox."),
    ).toBeVisible();
    await expect(page.getByText("Maybe try the fusebox.")).toHaveCount(0);
  });

  test("an escalated answer shows the disabled 'Ask the host' CTA", async ({
    page,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);

    const ndjson =
      [
        { type: "start", conversationId: "conv-e2e" },
        { type: "delta", text: "I could not find that in the guide." },
        {
          type: "final",
          answer: "I could not find that in the guide.",
          citations: [],
          media: [],
          confidence: 0,
          needsHost: true,
          mode: "ai",
        },
      ]
        .map((event) => JSON.stringify(event))
        .join("\n") + "\n";
    await page.route("**/api/ask", (route) =>
      route.fulfill({
        status: 200,
        headers: { "content-type": "application/x-ndjson" },
        body: ndjson,
      }),
    );

    await page.goto(`/${seeded.slug}/ask`);
    const ask = page.getByRole("button", { name: /send/i });
    await expect(ask).toBeEnabled();
    await page
      .getByPlaceholder(/ask about your stay/i)
      .fill("Where is the fusebox?");
    await ask.click();

    await expect(page.getByText(/your host can help with this/i)).toBeVisible();
    const cta = page.getByRole("button", { name: /ask the host/i });
    await expect(cta).toBeVisible();
    await expect(cta).toBeDisabled();
    await expect(cta).toHaveText(/coming soon/i);
  });

  test("a confident answer shows no 'Ask the host' CTA", async ({
    page,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);

    const ndjson =
      [
        { type: "start", conversationId: "conv-e2e" },
        { type: "delta", text: "In the kitchen drawer." },
        {
          type: "final",
          answer: "In the kitchen drawer.",
          citations: [],
          media: [],
          confidence: 0.9,
          needsHost: false,
          mode: "ai",
        },
      ]
        .map((event) => JSON.stringify(event))
        .join("\n") + "\n";
    await page.route("**/api/ask", (route) =>
      route.fulfill({
        status: 200,
        headers: { "content-type": "application/x-ndjson" },
        body: ndjson,
      }),
    );

    await page.goto(`/${seeded.slug}/ask`);
    const ask = page.getByRole("button", { name: /send/i });
    await expect(ask).toBeEnabled();
    await page
      .getByPlaceholder(/ask about your stay/i)
      .fill("Where is the screwdriver?");
    await ask.click();

    await expect(page.getByText("In the kitchen drawer.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /ask the host/i }),
    ).toHaveCount(0);
  });

  test("Ask about this room opens the chat scoped to the section", async ({
    page,
  }, testInfo) => {
    const seeded = await seed(testInfo);
    await unlock(page, seeded.slug, seeded.code);

    await page.goto(`/${seeded.slug}/sections/${seeded.sectionId}`);
    await page.getByRole("link", { name: /ask about this room/i }).click();
    await expect(page).toHaveURL(
      new RegExp(`/${seeded.slug}/ask\\?section=${seeded.sectionId}`),
    );
    await expect(
      page.getByText(new RegExp(`About: ${seeded.sectionName}`)),
    ).toBeVisible();
  });
});
