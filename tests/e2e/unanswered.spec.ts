import { createHmac } from "node:crypto";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import {
  SERVICE_ROLE_KEY,
  signInWithMagicLink,
  SUPABASE_URL,
  uniqueEmail,
} from "./helpers";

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

// Seeds a property with a stay plus one open and one resolved unanswered
// question via the service role, then checks the admin pages.
test("the admin sees open unanswered questions, not resolved ones", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);

  const email = uniqueEmail(testInfo);
  const { data: user, error: userError } = await supabase.auth.admin.createUser(
    { email, email_confirm: true },
  );
  if (userError) throw userError;
  await signInWithMagicLink(page, email);

  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const question = `Where is the fusebox? ${unique}`;
  const resolvedQuestion = `Resolved question ${unique}`;

  const { data: property, error: propertyError } = await supabase
    .from("properties")
    .insert({
      owner_id: user.user.id,
      slug: `e2e-unanswered-${unique}`.toLowerCase(),
      name: `Casa Unanswered ${unique}`,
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
      name: `Kitchen ${unique}`,
      icon: "cooking-pot",
      kind: "inside",
      position: 1,
    })
    .select("id")
    .single();
  if (sectionError) throw sectionError;

  const { data: item, error: itemError } = await supabase
    .from("knowledge_items")
    .insert({
      property_id: property.id,
      section_id: section.id,
      type: "faq",
      title: `Fusebox ${unique}`,
      body_md: "",
      data: {},
    })
    .select("id")
    .single();
  if (itemError) throw itemError;

  const { data: stay, error: stayError } = await supabase
    .from("stays")
    .insert({
      property_id: property.id,
      check_in: isoDays(-1),
      check_out: isoDays(3),
      code_hash: hashCode(property.id, "123456"),
      guest_name: "Ana",
      status: "active",
    })
    .select("id")
    .single();
  if (stayError) throw stayError;

  const { error: unansweredError } = await supabase
    .from("unanswered_questions")
    .insert([
      {
        property_id: property.id,
        stay_id: stay.id,
        question,
        locale: "en",
      },
      {
        property_id: property.id,
        stay_id: stay.id,
        question: resolvedQuestion,
        locale: "en",
        resolved_item_id: item.id,
      },
    ]);
  if (unansweredError) throw unansweredError;

  await page.goto(`/admin/properties/${property.id}`);
  const link = page.getByRole("link", {
    name: /unanswered questions \(1\)/i,
  });
  await expect(link).toBeVisible();
  await link.click();

  await expect(page).toHaveURL(
    new RegExp(`/admin/properties/${property.id}/unanswered`),
  );
  await expect(page.getByText(question)).toBeVisible();
  await expect(page.getByText(/Ana · Stay:/)).toBeVisible();
  await expect(page.getByText(resolvedQuestion)).toHaveCount(0);
});
