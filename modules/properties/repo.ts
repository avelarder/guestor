import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { createClient } from "@/lib/supabase/server";

import type { Property, PropertyInput, PropertySummary } from "./schema";

const PROPERTY_COLUMNS =
  "id, slug, name, address, city, lat, lng, timezone, default_locale, wifi_ssid, wifi_secret_id, checkin_time, checkout_time";

type PropertyRow = {
  id: string;
  slug: string;
  name: string;
  address: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  timezone: string;
  default_locale: string;
  wifi_ssid: string | null;
  wifi_secret_id: string | null;
  checkin_time: string | null;
  checkout_time: string | null;
};

function toProperty(row: PropertyRow): Property {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    address: row.address,
    city: row.city,
    lat: row.lat,
    lng: row.lng,
    timezone: row.timezone,
    defaultLocale: row.default_locale,
    wifiSsid: row.wifi_ssid,
    checkinTime: row.checkin_time,
    checkoutTime: row.checkout_time,
    hasWifiPassword: row.wifi_secret_id !== null,
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listOwnProperties(): Promise<PropertySummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select("id, slug, name, city, wifi_secret_id")
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    city: row.city,
    hasWifiPassword: row.wifi_secret_id !== null,
  }));
}

export async function getOwnProperty(id: string): Promise<Property | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select(PROPERTY_COLUMNS)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data ? toProperty(data as PropertyRow) : null;
}

export async function insertProperty(
  ownerId: string,
  input: PropertyInput & { slug: string },
): Promise<{ id: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .insert({
      owner_id: ownerId,
      slug: input.slug,
      name: input.name,
      address: input.address,
      city: input.city,
      lat: input.lat,
      lng: input.lng,
      timezone: input.timezone,
      default_locale: input.default_locale,
      wifi_ssid: input.wifi_ssid,
      checkin_time: input.checkin_time,
      checkout_time: input.checkout_time,
    })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id };
}

export async function updateProperty(
  id: string,
  input: PropertyInput & { slug: string },
): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .update({
      slug: input.slug,
      name: input.name,
      address: input.address,
      city: input.city,
      lat: input.lat,
      lng: input.lng,
      timezone: input.timezone,
      default_locale: input.default_locale,
      wifi_ssid: input.wifi_ssid,
      checkin_time: input.checkin_time,
      checkout_time: input.checkout_time,
    })
    .eq("id", id)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

export async function setWifiPassword(
  id: string,
  password: string | null,
): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_property_wifi_password", {
    p_property_id: id,
    // The RPC signature is `text` (nullable at runtime for clearing);
    // generated arg types only carry the base type.
    p_password: password as string,
  });
  if (error) throw error;
}

// Admin QR kit (issue #18): decrypts the Vault Wi-Fi secret through
// get_own_property_wifi_password, which only returns it to the owner.
export async function getOwnWifiPassword(id: string): Promise<string | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_own_property_wifi_password", {
    p_property_id: id,
  });
  if (error) throw error;
  return data;
}

export async function softDeleteProperty(id: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("soft_delete_property", {
    p_property_id: id,
  });
  if (error) throw error;
}

export type GuestProperty = Pick<
  Property,
  | "id"
  | "slug"
  | "name"
  | "timezone"
  | "wifiSsid"
  | "hasWifiPassword"
  | "checkinTime"
  | "checkoutTime"
>;

const GUEST_PROPERTY_COLUMNS =
  "id, slug, name, timezone, wifi_ssid, wifi_secret_id, checkin_time, checkout_time";

// Guest-guide read (issue #13). Called with the property id from a
// verified stay session; bypasses RLS on purpose.
export async function getGuestProperty(
  propertyId: string,
): Promise<GuestProperty | null> {
  if (!UUID_PATTERN.test(propertyId)) return null;
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("properties")
    .select(GUEST_PROPERTY_COLUMNS)
    .eq("id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as PropertyRow;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    timezone: row.timezone,
    wifiSsid: row.wifi_ssid,
    hasWifiPassword: row.wifi_secret_id !== null,
    checkinTime: row.checkin_time,
    checkoutTime: row.checkout_time,
  };
}

// Decrypts the Vault Wi-Fi secret through get_guest_wifi_password, which is
// executable by service_role only. Returns null when no password is set.
export async function getGuestWifiPassword(
  propertyId: string,
): Promise<string | null> {
  if (!UUID_PATTERN.test(propertyId)) return null;
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase.rpc("get_guest_wifi_password", {
    p_property_id: propertyId,
  });
  if (error) throw error;
  return data;
}
