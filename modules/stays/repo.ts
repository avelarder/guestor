import { createClient } from "@/lib/supabase/server";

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
