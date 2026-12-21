import type { Json } from "@/lib/supabase/database.types";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import type {
  GuestMediaRow,
  MediaKind,
  MediaStatus,
} from "@/modules/media/schema";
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

// ---------------------------------------------------------------------------
// Ask-me-anything reads/writes (issue #20). Guests never reach the DB; the
// /api/ask route has already verified the stay session, so all reads go
// through the service role scoped to the session property.
// ---------------------------------------------------------------------------

export type MatchedChunk = {
  chunkId: string;
  sourceType: "item" | "media";
  sourceId: string;
  chunkIndex: number;
  content: string;
  visibility: "public" | "stay_only";
  score: number;
};

export async function matchKnowledgeChunks(input: {
  propertyId: string;
  query: string;
  queryEmbedding: number[] | null;
  includeStayOnly: boolean;
  limit?: number;
}): Promise<MatchedChunk[]> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase.rpc("match_knowledge_chunks", {
    p_property_id: input.propertyId,
    p_query: input.query,
    p_query_embedding: input.queryEmbedding
      ? `[${input.queryEmbedding.join(",")}]`
      : undefined,
    p_include_stay_only: input.includeStayOnly,
    p_limit: input.limit ?? 6,
  });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    chunkId: row.chunk_id,
    sourceType: row.source_type,
    sourceId: row.source_id,
    chunkIndex: row.chunk_index,
    content: row.content,
    visibility: row.visibility,
    score: row.score,
  }));
}

// The client may echo back a conversation id; it is only honoured when the
// conversation is an open `ai` conversation of the same stay and property.
export async function getOrCreateAiConversation(input: {
  stayId: string;
  propertyId: string;
  conversationId?: string;
}): Promise<{ id: string }> {
  const supabase = createServiceRoleClient();
  if (input.conversationId) {
    const { data, error } = await supabase
      .from("conversations")
      .select("id")
      .eq("id", input.conversationId)
      .eq("stay_id", input.stayId)
      .eq("property_id", input.propertyId)
      .eq("kind", "ai")
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw error;
    if (data) return { id: data.id };
  }
  const { data, error } = await supabase
    .from("conversations")
    .insert({
      stay_id: input.stayId,
      property_id: input.propertyId,
      kind: "ai",
    })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id };
}

export type NewMessage = {
  propertyId: string;
  conversationId: string;
  role: "guest" | "assistant" | "host";
  content: string;
  citations?: Json;
  mediaIds?: string[];
  confidence?: number | null;
};

export async function insertMessage(message: NewMessage): Promise<string> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("messages")
    .insert({
      property_id: message.propertyId,
      conversation_id: message.conversationId,
      role: message.role,
      content: message.content,
      citations: message.citations ?? [],
      media_ids: message.mediaIds ?? [],
      confidence: message.confidence ?? null,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

export type RecentMessage = {
  role: "guest" | "assistant" | "host";
  content: string;
};

export async function listRecentMessages(input: {
  conversationId: string;
  propertyId: string;
  limit?: number;
}): Promise<RecentMessage[]> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("messages")
    .select("role, content")
    .eq("conversation_id", input.conversationId)
    .eq("property_id", input.propertyId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(input.limit ?? 6);
  if (error) throw error;
  return (data ?? [])
    .reverse()
    .map((row) => ({ role: row.role, content: row.content }));
}

// Source info needed to build citations and resolve media: item title /
// media caption plus the owning section. Media must still be published.
export type ChunkSourceRef = {
  sourceType: "item" | "media";
  sourceId: string;
  title: string | null;
  sectionId: string | null;
  sectionName: string | null;
};

export async function listChunkSourceRefs(input: {
  propertyId: string;
  itemIds: string[];
  mediaIds: string[];
}): Promise<Map<string, ChunkSourceRef>> {
  const supabase = createServiceRoleClient();
  const refs = new Map<string, ChunkSourceRef>();

  const [items, media] = await Promise.all([
    input.itemIds.length === 0
      ? { data: [], error: null }
      : await supabase
          .from("knowledge_items")
          .select("id, title, section_id, sections(name)")
          .eq("property_id", input.propertyId)
          .in("id", input.itemIds)
          .is("deleted_at", null),
    input.mediaIds.length === 0
      ? { data: [], error: null }
      : await supabase
          .from("media_assets")
          .select("id, caption, section_id, sections(name)")
          .eq("property_id", input.propertyId)
          .eq("status", "published")
          .in("id", input.mediaIds)
          .is("deleted_at", null),
  ]);
  if (items.error) throw items.error;
  if (media.error) throw media.error;

  type RefRow = {
    id: string;
    section_id: string | null;
    sections: { name: string } | { name: string }[] | null;
  };
  const sectionName = (row: RefRow) =>
    Array.isArray(row.sections)
      ? (row.sections[0]?.name ?? null)
      : (row.sections?.name ?? null);

  for (const row of items.data as unknown as (RefRow & { title: string })[]) {
    refs.set(`item:${row.id}`, {
      sourceType: "item",
      sourceId: row.id,
      title: row.title,
      sectionId: row.section_id,
      sectionName: sectionName(row),
    });
  }
  for (const row of media.data as unknown as (RefRow & {
    caption: string | null;
  })[]) {
    refs.set(`media:${row.id}`, {
      sourceType: "media",
      sourceId: row.id,
      title: row.caption,
      sectionId: row.section_id,
      sectionName: sectionName(row),
    });
  }
  return refs;
}

const ASK_MEDIA_COLUMNS =
  "id, kind, caption, alt, storage_path, mux_playback_id, width, height";

type AskMediaDbRow = {
  id: string;
  kind: MediaKind;
  caption: string | null;
  alt: string | null;
  storage_path: string | null;
  mux_playback_id: string | null;
  width: number | null;
  height: number | null;
};

// Media rows for the `media` chunk ids the model selected — published only,
// same property. Feeds buildGalleryItems for the answer photos.
export async function listAskMedia(input: {
  propertyId: string;
  mediaIds: string[];
}): Promise<GuestMediaRow[]> {
  if (input.mediaIds.length === 0) return [];
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("media_assets")
    .select(ASK_MEDIA_COLUMNS)
    .eq("property_id", input.propertyId)
    .eq("status", "published" satisfies MediaStatus)
    .in("id", input.mediaIds)
    .is("deleted_at", null);
  if (error) throw error;
  const rows = new Map(
    (data ?? []).map((row) => {
      const r = row as unknown as AskMediaDbRow;
      return [
        r.id,
        {
          id: r.id,
          kind: r.kind,
          caption: r.caption,
          alt: r.alt,
          storagePath: r.storage_path,
          muxPlaybackId: r.mux_playback_id,
          width: r.width,
          height: r.height,
        },
      ];
    }),
  );
  // The caller's id list carries the relevance order; DB order is arbitrary.
  return input.mediaIds
    .map((id) => rows.get(id))
    .filter((row): row is GuestMediaRow => row !== undefined);
}

// Grounding for web answers (issue #21): city, coordinates and timezone
// of a live property — never name, slug or address.
export type AskLocationRow = {
  city: string | null;
  lat: number | null;
  lng: number | null;
  timezone: string;
};

export async function getAskLocation(
  propertyId: string,
): Promise<AskLocationRow> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("properties")
    .select("city, lat, lng, timezone")
    .eq("id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return {
    city: data?.city ?? null,
    lat: data?.lat ?? null,
    lng: data?.lng ?? null,
    timezone: data?.timezone ?? "UTC",
  };
}
