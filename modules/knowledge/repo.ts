import type { Json } from "@/lib/supabase/database.types";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { createClient } from "@/lib/supabase/server";

import type { TemplateItem, TemplateSection } from "./templates";
import type {
  KnowledgeItem,
  KnowledgeSchedule,
  KnowledgeType,
  KnowledgeVisibility,
} from "./types";

const ITEM_COLUMNS =
  "id, property_id, section_id, type, title, body_md, data, schedule, visibility, checkin_essential, created_at, updated_at";

type KnowledgeItemRow = {
  id: string;
  property_id: string;
  section_id: string | null;
  type: KnowledgeType;
  title: string;
  body_md: string;
  data: Record<string, unknown>;
  schedule: KnowledgeSchedule | null;
  visibility: KnowledgeVisibility;
  checkin_essential: boolean;
  created_at: string;
  updated_at: string;
};

function toKnowledgeItem(row: KnowledgeItemRow): KnowledgeItem {
  return {
    id: row.id,
    propertyId: row.property_id,
    sectionId: row.section_id,
    type: row.type,
    title: row.title,
    bodyMd: row.body_md,
    data: row.data ?? {},
    schedule: row.schedule,
    visibility: row.visibility,
    checkinEssential: row.checkin_essential,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listOwnKnowledgeItems(
  propertyId: string,
): Promise<KnowledgeItem[]> {
  if (!UUID_PATTERN.test(propertyId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("knowledge_items")
    .select(ITEM_COLUMNS)
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => toKnowledgeItem(row as KnowledgeItemRow));
}

export async function getOwnKnowledgeItem(
  propertyId: string,
  itemId: string,
): Promise<KnowledgeItem | null> {
  if (!UUID_PATTERN.test(propertyId) || !UUID_PATTERN.test(itemId)) {
    return null;
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("knowledge_items")
    .select(ITEM_COLUMNS)
    .eq("id", itemId)
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data ? toKnowledgeItem(data as KnowledgeItemRow) : null;
}

export async function countOwnKnowledgeItems(
  propertyId: string,
): Promise<number> {
  if (!UUID_PATTERN.test(propertyId)) return 0;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("knowledge_items")
    .select("id")
    .eq("property_id", propertyId)
    .is("deleted_at", null);
  if (error) throw error;
  return (data ?? []).length;
}

export type KnowledgeItemWrite = {
  section_id: string | null;
  title: string;
  body_md: string;
  data: Record<string, unknown>;
  schedule: KnowledgeSchedule | null;
  visibility: KnowledgeVisibility;
  checkin_essential: boolean;
};

export async function insertKnowledgeItem(
  propertyId: string,
  input: KnowledgeItemWrite & { type: KnowledgeType },
): Promise<{ id: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("knowledge_items")
    .insert({
      property_id: propertyId,
      section_id: input.section_id,
      type: input.type,
      title: input.title,
      body_md: input.body_md,
      data: input.data as unknown as NonNullable<Json>,
      schedule: input.schedule as unknown as Json | undefined,
      visibility: input.visibility,
      checkin_essential: input.checkin_essential,
    })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id };
}

export async function updateKnowledgeItem(
  itemId: string,
  input: KnowledgeItemWrite,
): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("knowledge_items")
    .update({
      section_id: input.section_id,
      title: input.title,
      body_md: input.body_md,
      data: input.data as unknown as NonNullable<Json>,
      schedule: input.schedule as unknown as Json | undefined,
      visibility: input.visibility,
      checkin_essential: input.checkin_essential,
    })
    .eq("id", itemId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

export async function softDeleteKnowledgeItem(itemId: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("soft_delete_knowledge_item", {
    p_item_id: itemId,
  });
  if (error) throw error;
}

export async function applyKnowledgeTemplateRpc(
  propertyId: string,
  sections: TemplateSection[],
  items: TemplateItem[],
): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("apply_knowledge_template", {
    p_property_id: propertyId,
    p_sections: JSON.parse(JSON.stringify(sections)),
    p_items: JSON.parse(JSON.stringify(items)),
  });
  if (error) throw error;
}

// Read contract for the guest guide (#13). Called with the property id and
// the #12 session verification result; bypasses RLS on purpose and never
// returns stay_only items to unverified guests.
export async function listGuestKnowledgeItems(
  propertyId: string,
  { stayVerified }: { stayVerified: boolean },
): Promise<KnowledgeItem[]> {
  if (!UUID_PATTERN.test(propertyId)) return [];
  const supabase = createServiceRoleClient();
  let query = supabase
    .from("knowledge_items")
    .select(ITEM_COLUMNS)
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (!stayVerified) {
    query = query.eq("visibility", "public");
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((row) => toKnowledgeItem(row as KnowledgeItemRow));
}
