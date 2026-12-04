import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { createClient } from "@/lib/supabase/server";

import { isSectionIconKey } from "./icons";
import type { Section, SectionInput, SectionKind } from "./schema";

const SECTION_COLUMNS = "id, property_id, name, icon, kind, position";

type SectionRow = {
  id: string;
  property_id: string;
  name: string;
  icon: string | null;
  kind: SectionKind;
  position: number;
};

function toSection(row: SectionRow): Section {
  return {
    id: row.id,
    propertyId: row.property_id,
    name: row.name,
    icon: row.icon !== null && isSectionIconKey(row.icon) ? row.icon : null,
    kind: row.kind,
    position: row.position,
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listOwnSections(propertyId: string): Promise<Section[]> {
  if (!UUID_PATTERN.test(propertyId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sections")
    .select(SECTION_COLUMNS)
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .order("kind", { ascending: true })
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => toSection(row as SectionRow));
}

export async function getOwnSection(
  propertyId: string,
  sectionId: string,
): Promise<Section | null> {
  if (!UUID_PATTERN.test(propertyId) || !UUID_PATTERN.test(sectionId)) {
    return null;
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sections")
    .select(SECTION_COLUMNS)
    .eq("id", sectionId)
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data ? toSection(data as SectionRow) : null;
}

export async function insertSection(
  propertyId: string,
  input: SectionInput & { position: number },
): Promise<{ id: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sections")
    .insert({
      property_id: propertyId,
      name: input.name,
      icon: input.icon,
      kind: input.kind,
      position: input.position,
    })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id };
}

export async function updateSection(
  sectionId: string,
  input: SectionInput & { position?: number },
): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sections")
    .update({
      name: input.name,
      icon: input.icon,
      kind: input.kind,
      ...(input.position !== undefined ? { position: input.position } : {}),
    })
    .eq("id", sectionId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

export async function reorderSections(
  propertyId: string,
  sectionIds: string[],
): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("reorder_sections", {
    p_property_id: propertyId,
    p_section_ids: sectionIds,
  });
  if (error) throw error;
}

export async function softDeleteSection(sectionId: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("soft_delete_section", {
    p_section_id: sectionId,
  });
  if (error) throw error;
}

// Ordered read for the guest landing page (#13). Called with the property
// id from a verified stay session; bypasses RLS on purpose.
export async function listGuestSections(
  propertyId: string,
): Promise<Section[]> {
  if (!UUID_PATTERN.test(propertyId)) return [];
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("sections")
    .select(SECTION_COLUMNS)
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .order("kind", { ascending: true })
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => toSection(row as SectionRow));
}

// Single-section guest read (issue #13): UUID-checked, property-scoped,
// deleted_at-aware. Returns null when the section is not part of the
// property; the page turns that into a 404.
export async function getGuestSection(
  propertyId: string,
  sectionId: string,
): Promise<Section | null> {
  if (!UUID_PATTERN.test(propertyId) || !UUID_PATTERN.test(sectionId)) {
    return null;
  }
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("sections")
    .select(SECTION_COLUMNS)
    .eq("id", sectionId)
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data ? toSection(data as SectionRow) : null;
}
