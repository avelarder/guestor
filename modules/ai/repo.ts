import type { Json } from "@/lib/supabase/database.types";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import type { MediaKind } from "@/modules/media/schema";
import type {
  KnowledgeItem,
  KnowledgeSchedule,
  KnowledgeType,
  KnowledgeVisibility,
} from "@/modules/knowledge/types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Indexing reads (issue #19). Jobs run without a user session, so everything
// here goes through the service role. Liveness (deleted_at, published status,
// live property) is checked on every load: the job re-reads the current row
// instead of trusting the event payload.
// ---------------------------------------------------------------------------

const INDEXING_ITEM_COLUMNS =
  "id, property_id, section_id, type, title, body_md, data, schedule, visibility, checkin_essential, created_at, updated_at";

type IndexingItemRow = {
  id: string;
  property_id: string;
  section_id: string | null;
  type: KnowledgeType;
  title: string;
  body_md: string;
  data: Record<string, unknown> | null;
  schedule: KnowledgeSchedule | null;
  visibility: KnowledgeVisibility;
  checkin_essential: boolean;
  created_at: string;
  updated_at: string;
};

export type ItemForIndexing = {
  item: KnowledgeItem;
  sectionName: string | null;
  locale: string;
};

async function isPropertyLive(propertyId: string): Promise<boolean> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("properties")
    .select("id")
    .eq("id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

async function getSectionName(
  propertyId: string,
  sectionId: string | null,
): Promise<string | null> {
  if (!sectionId) return null;
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("sections")
    .select("name")
    .eq("id", sectionId)
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data?.name ?? null;
}

async function getPropertyLocale(propertyId: string): Promise<string> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("properties")
    .select("default_locale")
    .eq("id", propertyId)
    .maybeSingle();
  if (error) throw error;
  return data?.default_locale ?? "en";
}

// Returns null when the item is missing, deleted or its property is gone:
// the caller then drops the chunk set.
export async function getItemForIndexing(
  itemId: string,
): Promise<ItemForIndexing | null> {
  if (!UUID_PATTERN.test(itemId)) return null;
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("knowledge_items")
    .select(INDEXING_ITEM_COLUMNS)
    .eq("id", itemId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  const row = data as IndexingItemRow | null;
  if (!row || !(await isPropertyLive(row.property_id))) return null;
  const [sectionName, locale] = await Promise.all([
    getSectionName(row.property_id, row.section_id),
    getPropertyLocale(row.property_id),
  ]);
  return {
    item: {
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
    },
    sectionName,
    locale,
  };
}

export type MediaForIndexing = {
  id: string;
  propertyId: string;
  sectionId: string;
  kind: MediaKind;
  caption: string | null;
  alt: string | null;
  aiTags: string[];
  aiVisibleItems: string[];
  sectionName: string | null;
};

const INDEXING_MEDIA_COLUMNS =
  "id, property_id, section_id, kind, caption, alt, ai_tags, ai_visible_items";

type IndexingMediaRow = {
  id: string;
  property_id: string;
  section_id: string;
  kind: MediaKind;
  caption: string | null;
  alt: string | null;
  ai_tags: string[] | null;
  ai_visible_items: string[] | null;
};

// Only published, non-deleted media of a live property is indexable.
export async function getMediaForIndexing(
  mediaId: string,
): Promise<MediaForIndexing | null> {
  if (!UUID_PATTERN.test(mediaId)) return null;
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("media_assets")
    .select(INDEXING_MEDIA_COLUMNS)
    .eq("id", mediaId)
    .eq("status", "published")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  const row = data as IndexingMediaRow | null;
  if (!row || !(await isPropertyLive(row.property_id))) return null;
  const sectionName = await getSectionName(row.property_id, row.section_id);
  return {
    id: row.id,
    propertyId: row.property_id,
    sectionId: row.section_id,
    kind: row.kind,
    caption: row.caption,
    alt: row.alt,
    aiTags: row.ai_tags ?? [],
    aiVisibleItems: row.ai_visible_items ?? [],
    sectionName,
  };
}

// ---------------------------------------------------------------------------
// Chunk reads/writes
// ---------------------------------------------------------------------------

export type SourceChunk = {
  contentHash: string;
  embedding: number[] | null;
};

function parseVector(value: unknown): number[] | null {
  if (typeof value !== "string" || value === "") return null;
  const trimmed = value.trim();
  const inner = trimmed.startsWith("[") ? trimmed.slice(1, -1) : trimmed;
  const numbers = inner
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((part) => Number.isFinite(part));
  return numbers.length > 0 ? numbers : null;
}

export async function listSourceChunks(
  sourceType: "item" | "media",
  sourceId: string,
): Promise<SourceChunk[]> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("knowledge_chunks")
    .select("content_hash, embedding")
    .eq("source_type", sourceType)
    .eq("source_id", sourceId);
  if (error) throw error;
  return (data ?? []).map((row) => ({
    contentHash: row.content_hash,
    embedding: parseVector(row.embedding),
  }));
}

export type NewChunk = {
  chunk_index: number;
  content: string;
  content_hash: string;
  embedding: number[] | null;
};

export async function replaceKnowledgeChunks(
  sourceType: "item" | "media",
  sourceId: string,
  chunks: NewChunk[],
): Promise<number> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase.rpc("replace_knowledge_chunks", {
    p_source_type: sourceType,
    p_source_id: sourceId,
    p_chunks: chunks as unknown as Json,
  });
  if (error) throw error;
  return data ?? 0;
}

export async function deleteKnowledgeChunks(
  sourceType: "item" | "media",
  sourceId: string,
): Promise<void> {
  const supabase = createServiceRoleClient();
  const { error } = await supabase.rpc("delete_knowledge_chunks", {
    p_source_type: sourceType,
    p_source_id: sourceId,
  });
  if (error) throw error;
}

export type IndexDriftRow = {
  sourceType: "item" | "media";
  sourceId: string;
  propertyId: string;
  sectionId: string | null;
  kind: MediaKind | null;
};

export async function listIndexDrift(
  limit: number,
  includeMissingEmbeddings: boolean,
): Promise<IndexDriftRow[]> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase.rpc("list_index_drift", {
    p_limit: limit,
    p_include_missing_embeddings: includeMissingEmbeddings,
  });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    sourceType: row.source_type,
    sourceId: row.source_id,
    propertyId: row.property_id,
    sectionId: row.section_id,
    kind: row.kind,
  }));
}
