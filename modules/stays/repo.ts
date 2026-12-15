import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

import type { Locale } from "@/modules/i18n/schema";

import type { StayInput, StaySummary } from "./schema";

// code_hash is deliberately never selected.
const STAY_COLUMNS =
  "id, property_id, check_in, check_out, guest_name, guest_phone, status, source, created_at";

type StayRow = {
  id: string;
  property_id: string;
  check_in: string;
  check_out: string;
  guest_name: string | null;
  guest_phone: string | null;
  status: StaySummary["status"];
};

function toStaySummary(row: StayRow): StaySummary {
  return {
    id: row.id,
    propertyId: row.property_id,
    guestName: row.guest_name,
    guestPhone: row.guest_phone,
    checkIn: row.check_in,
    checkOut: row.check_out,
    status: row.status,
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listOwnStays(propertyId: string): Promise<StaySummary[]> {
  if (!UUID_PATTERN.test(propertyId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stays")
    .select(STAY_COLUMNS)
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .order("check_in", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => toStaySummary(row as StayRow));
}

export async function getOwnStay(
  propertyId: string,
  stayId: string,
): Promise<StaySummary | null> {
  if (!UUID_PATTERN.test(propertyId) || !UUID_PATTERN.test(stayId)) {
    return null;
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stays")
    .select(STAY_COLUMNS)
    .eq("id", stayId)
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data ? toStaySummary(data as StayRow) : null;
}

export async function createStayRpc(
  propertyId: string,
  input: StayInput & { code_hash: string },
): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_stay", {
    p_property_id: propertyId,
    p_check_in: input.check_in,
    p_check_out: input.check_out,
    // The generated arg types are non-null, but the RPC accepts NULLs.
    p_guest_name: input.guest_name as string,
    p_guest_phone: input.guest_phone as string,
    p_code_hash: input.code_hash,
  });
  if (error) throw error;
  return data;
}

export async function regenerateStayCodeRpc(
  stayId: string,
  codeHash: string,
): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("regenerate_stay_code", {
    p_stay_id: stayId,
    p_code_hash: codeHash,
  });
  if (error) throw error;
}

export async function revokeStayRpc(stayId: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_stay", { p_stay_id: stayId });
  if (error) throw error;
}

// --- Guest teaser / session queries (service role, guests never use RLS) ---

const STAY_VERIFICATION_GRACE_MS = 12 * 60 * 60 * 1000;

export type TeaserProperty = {
  id: string;
  slug: string;
  name: string;
  defaultLocale: Locale;
  coverMediaId: string | null;
};

export async function getTeaserPropertyBySlug(
  slug: string,
): Promise<TeaserProperty | null> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("properties")
    .select("id, slug, name, default_locale, cover_media_id")
    .eq("slug", slug)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    slug: data.slug,
    name: data.name,
    defaultLocale: data.default_locale,
    coverMediaId: data.cover_media_id,
  };
}

// A code matches an active, non-deleted stay of the property whose
// check_out + 12 h grace period is still in the future.
export async function findVerifiableStay(
  propertyId: string,
  codeHash: string,
): Promise<{ id: string; checkOut: string } | null> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("stays")
    .select("id, check_out")
    .eq("property_id", propertyId)
    .eq("code_hash", codeHash)
    .eq("status", "active")
    .is("deleted_at", null)
    .gt(
      "check_out",
      new Date(Date.now() - STAY_VERIFICATION_GRACE_MS).toISOString(),
    )
    .maybeSingle();
  if (error) throw error;
  return data ? { id: data.id, checkOut: data.check_out } : null;
}

export async function createGuestSession({
  propertyId,
  stayId,
  expiresAt,
  locale,
}: {
  propertyId: string;
  stayId: string;
  /** ISO timestamp: stay check_out + 12 h. */
  expiresAt: string;
  locale: Locale;
}): Promise<string> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("guest_sessions")
    .insert({
      property_id: propertyId,
      stay_id: stayId,
      expires_at: expiresAt,
      locale,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

export type GuestSessionContext = {
  session: {
    id: string;
    propertyId: string;
    stayId: string;
    expiresAt: string;
    revokedAt: string | null;
    deletedAt: string | null;
  };
  stay: {
    id: string;
    status: StaySummary["status"];
    checkOut: string;
    deletedAt: string | null;
  };
  property: { id: string; slug: string };
};

type GuestSessionContextRow = {
  id: string;
  property_id: string;
  stay_id: string;
  expires_at: string;
  revoked_at: string | null;
  deleted_at: string | null;
  stays: {
    id: string;
    status: StaySummary["status"];
    check_out: string;
    deleted_at: string | null;
  } | null;
  properties: { id: string; slug: string } | null;
};

export async function getGuestSessionContext(
  sessionId: string,
): Promise<GuestSessionContext | null> {
  if (!UUID_PATTERN.test(sessionId)) return null;
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("guest_sessions")
    .select(
      "id, property_id, stay_id, expires_at, revoked_at, deleted_at, stays!guest_sessions_stay_id_property_id_fkey(id, status, check_out, deleted_at), properties(id, slug)",
    )
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw error;
  const row = data as GuestSessionContextRow | null;
  if (!row || !row.stays || !row.properties) return null;
  return {
    session: {
      id: row.id,
      propertyId: row.property_id,
      stayId: row.stay_id,
      expiresAt: row.expires_at,
      revokedAt: row.revoked_at,
      deletedAt: row.deleted_at,
    },
    stay: {
      id: row.stays.id,
      status: row.stays.status,
      checkOut: row.stays.check_out,
      deletedAt: row.stays.deleted_at,
    },
    property: { id: row.properties.id, slug: row.properties.slug },
  };
}
