import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { createClient } from "@/lib/supabase/server";

import type { Locale } from "@/modules/i18n/schema";

import { normalizeQuestion } from "./service";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Writes run with the service role, always scoped to the verified session's
// property and stay — guests never reach the table directly.
// ---------------------------------------------------------------------------

export async function findOpenDuplicate(input: {
  propertyId: string;
  stayId: string;
  normalized: string;
}): Promise<string | null> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("unanswered_questions")
    .select("id, question")
    .eq("property_id", input.propertyId)
    .eq("stay_id", input.stayId)
    .is("resolved_item_id", null)
    .is("deleted_at", null);
  if (error) throw error;
  const match = (data ?? []).find(
    (row) => normalizeQuestion(row.question) === input.normalized,
  );
  return match ? match.id : null;
}

export async function insertUnanswered(input: {
  propertyId: string;
  stayId: string;
  question: string;
  locale: Locale;
}): Promise<string> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("unanswered_questions")
    .insert({
      property_id: input.propertyId,
      stay_id: input.stayId,
      question: input.question,
      locale: input.locale,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

// ---------------------------------------------------------------------------
// Admin reads go through the RLS client so cross-tenant property ids return
// empty; stays are fetched in a second query (the FK is composite, which
// PostgREST cannot embed).
// ---------------------------------------------------------------------------

const OPEN_COLUMNS = "id, stay_id, question, locale, created_at";

type OpenRow = {
  id: string;
  stay_id: string;
  question: string;
  locale: string;
  created_at: string;
};

export type UnansweredItem = {
  id: string;
  question: string;
  locale: string;
  createdAt: string;
  stay: {
    checkIn: string;
    checkOut: string;
    guestName: string | null;
  } | null;
};

export async function listOpenUnanswered(
  propertyId: string,
): Promise<UnansweredItem[]> {
  if (!UUID_PATTERN.test(propertyId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("unanswered_questions")
    .select(OPEN_COLUMNS)
    .eq("property_id", propertyId)
    .is("resolved_item_id", null)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  const rows = (data ?? []) as OpenRow[];

  const stayIds = [...new Set(rows.map((row) => row.stay_id))];
  const stays = new Map<
    string,
    { check_in: string; check_out: string; guest_name: string | null }
  >();
  if (stayIds.length > 0) {
    const { data: stayRows, error: stayError } = await supabase
      .from("stays")
      .select("id, check_in, check_out, guest_name")
      .eq("property_id", propertyId)
      .in("id", stayIds);
    if (stayError) throw stayError;
    for (const stay of stayRows ?? []) stays.set(stay.id, stay);
  }

  return rows.map((row) => {
    const stay = stays.get(row.stay_id);
    return {
      id: row.id,
      question: row.question,
      locale: row.locale,
      createdAt: row.created_at,
      stay: stay
        ? {
            checkIn: stay.check_in,
            checkOut: stay.check_out,
            guestName: stay.guest_name,
          }
        : null,
    };
  });
}

export async function countOpenUnanswered(propertyId: string): Promise<number> {
  if (!UUID_PATTERN.test(propertyId)) return 0;
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("unanswered_questions")
    .select("id", { count: "exact", head: true })
    .eq("property_id", propertyId)
    .is("resolved_item_id", null)
    .is("deleted_at", null);
  if (error) throw error;
  return count ?? 0;
}
