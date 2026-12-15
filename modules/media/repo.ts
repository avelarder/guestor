import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { createClient } from "@/lib/supabase/server";

import type {
  GuestMediaRow,
  MediaAsset,
  MediaKind,
  MediaStatus,
  ReviewQueueItem,
} from "./schema";

export const MEDIA_BUCKET = "media";

const MEDIA_COLUMNS =
  "id, property_id, section_id, kind, storage_path, mux_upload_id, mux_asset_id, mux_playback_id, status";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type MediaRow = {
  id: string;
  property_id: string;
  section_id: string;
  kind: MediaKind;
  storage_path: string | null;
  mux_upload_id: string | null;
  mux_asset_id: string | null;
  mux_playback_id: string | null;
  status: MediaStatus;
};

function toMediaAsset(row: MediaRow): MediaAsset {
  return {
    id: row.id,
    propertyId: row.property_id,
    sectionId: row.section_id,
    kind: row.kind,
    storagePath: row.storage_path,
    muxUploadId: row.mux_upload_id,
    muxAssetId: row.mux_asset_id,
    muxPlaybackId: row.mux_playback_id,
    status: row.status,
  };
}

export async function listSectionMedia(
  propertyId: string,
  sectionId: string,
): Promise<MediaAsset[]> {
  if (!UUID_PATTERN.test(propertyId) || !UUID_PATTERN.test(sectionId)) {
    return [];
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_assets")
    .select(MEDIA_COLUMNS)
    .eq("property_id", propertyId)
    .eq("section_id", sectionId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => toMediaAsset(row as MediaRow));
}

export async function findMediaByMuxUploadId(
  propertyId: string,
  muxUploadId: string,
): Promise<MediaAsset | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_assets")
    .select(MEDIA_COLUMNS)
    .eq("property_id", propertyId)
    .eq("mux_upload_id", muxUploadId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data ? toMediaAsset(data as MediaRow) : null;
}

export async function insertMediaAsset(input: {
  id: string;
  propertyId: string;
  sectionId: string;
  kind: MediaKind;
  storagePath?: string | null;
  muxUploadId?: string | null;
  muxAssetId?: string | null;
}): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.from("media_assets").insert({
    id: input.id,
    property_id: input.propertyId,
    section_id: input.sectionId,
    kind: input.kind,
    storage_path: input.storagePath ?? null,
    mux_upload_id: input.muxUploadId ?? null,
    mux_asset_id: input.muxAssetId ?? null,
    status: "uploaded",
  });
  if (error) throw error;
}

// Storage helpers below run with the service role: the `media` bucket is
// private and grants no storage.objects policies to anon/authenticated.
type StorageApi = ReturnType<
  ReturnType<typeof createServiceRoleClient>["storage"]["from"]
>;

function mediaStorage(): StorageApi {
  return createServiceRoleClient().storage.from(MEDIA_BUCKET);
}

export async function createSignedUpload(path: string): Promise<{
  path: string;
  token: string;
} | null> {
  const { data, error } = await mediaStorage().createSignedUploadUrl(path);
  if (error || !data) return null;
  return { path: data.path, token: data.token };
}

export async function downloadObject(path: string): Promise<Buffer | null> {
  const { data, error } = await mediaStorage().download(path);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}

export async function uploadObject(
  path: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  const { error } = await mediaStorage().upload(path, body, {
    contentType,
    upsert: false,
  });
  if (error) throw error;
}

export async function removeObjects(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await mediaStorage().remove(paths);
  if (error) throw error;
}

export async function createSignedVariantUrl(
  path: string,
  transform: {
    width?: number;
    height?: number;
    resize?: "cover" | "contain" | "fill";
    quality?: number;
  },
  expiresIn = 3600,
): Promise<string | null> {
  const { data, error } = await mediaStorage().createSignedUrl(
    path,
    expiresIn,
    { transform },
  );
  if (error || !data) return null;
  return data.signedUrl;
}

// ---------------------------------------------------------------------------
// Service-role helpers for the processing pipeline (issue #15). Jobs and
// webhooks have no user session; callers always filter by the ids from the
// verified event.
// ---------------------------------------------------------------------------

const PROCESSING_COLUMNS = `${MEDIA_COLUMNS}, created_at, deleted_at`;

type MediaProcessingRow = MediaRow & {
  created_at: string;
  deleted_at: string | null;
};

export type MediaForProcessing = MediaAsset & {
  createdAt: string;
  deletedAt: string | null;
};

function toMediaForProcessing(row: MediaProcessingRow): MediaForProcessing {
  return {
    ...toMediaAsset(row),
    createdAt: row.created_at,
    deletedAt: row.deleted_at,
  };
}

export async function getMediaForProcessing(
  mediaId: string,
): Promise<MediaForProcessing | null> {
  if (!UUID_PATTERN.test(mediaId)) return null;
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("media_assets")
    .select(PROCESSING_COLUMNS)
    .eq("id", mediaId)
    .maybeSingle();
  if (error) throw error;
  return data ? toMediaForProcessing(data as MediaProcessingRow) : null;
}

export async function markProcessing(mediaId: string): Promise<void> {
  const supabase = createServiceRoleClient();
  const { error } = await supabase
    .from("media_assets")
    .update({ status: "processing", processing_error: null })
    .eq("id", mediaId)
    .in("status", ["uploaded", "processing"])
    .is("deleted_at", null);
  if (error) throw error;
}

export async function saveVideoAsset(
  mediaId: string,
  fields: {
    muxAssetId: string;
    muxPlaybackId: string | null;
    width: number | null;
    height: number | null;
  },
): Promise<void> {
  const supabase = createServiceRoleClient();
  const { error } = await supabase
    .from("media_assets")
    .update({
      mux_asset_id: fields.muxAssetId,
      mux_playback_id: fields.muxPlaybackId,
      width: fields.width,
      height: fields.height,
    })
    .eq("id", mediaId)
    .eq("status", "processing")
    .is("deleted_at", null);
  if (error) throw error;
}

export async function saveCaption(
  mediaId: string,
  fields: {
    aiCaption: string | null;
    aiTags: string[];
    aiVisibleItems: string[];
    width?: number | null;
    height?: number | null;
  },
): Promise<void> {
  const supabase = createServiceRoleClient();
  const { error } = await supabase
    .from("media_assets")
    .update({
      ai_caption: fields.aiCaption,
      ai_tags: fields.aiTags,
      ai_visible_items: fields.aiVisibleItems,
      ...(fields.width !== undefined ? { width: fields.width } : {}),
      ...(fields.height !== undefined ? { height: fields.height } : {}),
      status: "needs_review",
    })
    .eq("id", mediaId)
    .eq("status", "processing")
    .is("deleted_at", null);
  if (error) throw error;
}

export async function markFailed(
  mediaId: string,
  processingError: string,
): Promise<void> {
  const supabase = createServiceRoleClient();
  const { error } = await supabase
    .from("media_assets")
    .update({ status: "failed", processing_error: processingError })
    .eq("id", mediaId)
    .in("status", ["uploaded", "processing"])
    .is("deleted_at", null);
  if (error) throw error;
}

export async function listStuckUploaded(
  limit = 100,
): Promise<MediaForProcessing[]> {
  const supabase = createServiceRoleClient();
  const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("media_assets")
    .select(PROCESSING_COLUMNS)
    .eq("status", "uploaded")
    .lt("created_at", cutoff)
    .is("deleted_at", null)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((row) =>
    toMediaForProcessing(row as MediaProcessingRow),
  );
}

export type CaptionContext = {
  sectionName: string;
  sectionKind: "inside" | "outside";
  locale: string;
};

export async function getCaptionContext(
  propertyId: string,
  sectionId: string,
): Promise<CaptionContext | null> {
  const supabase = createServiceRoleClient();
  const { data: section, error: sectionError } = await supabase
    .from("sections")
    .select("name, kind")
    .eq("id", sectionId)
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (sectionError) throw sectionError;
  if (!section) return null;
  const { data: property, error: propertyError } = await supabase
    .from("properties")
    .select("default_locale")
    .eq("id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (propertyError) throw propertyError;
  if (!property) return null;
  return {
    sectionName: section.name,
    sectionKind: section.kind,
    locale: property.default_locale,
  };
}

export type IncomingObject = {
  path: string;
  createdAt: string | null;
};

// Lists objects under `incoming/{property_id}/` in the media bucket.
export async function listIncomingObjects(): Promise<IncomingObject[]> {
  const storage = mediaStorage();
  const { data: folders, error } = await storage.list("incoming", {
    limit: 1000,
  });
  if (error || !folders) return [];
  const objects: IncomingObject[] = [];
  for (const folder of folders) {
    const { data: files, error: listError } = await storage.list(
      `incoming/${folder.name}`,
      { limit: 1000 },
    );
    if (listError || !files) continue;
    for (const file of files) {
      if (file.id === null) continue;
      objects.push({
        path: `incoming/${folder.name}/${file.name}`,
        createdAt: file.created_at,
      });
    }
  }
  return objects;
}

// ---------------------------------------------------------------------------
// Review queue (issue #16). Admin reads/writes use the RLS client so
// cross-tenant ids behave as not found; guest reads use the service role
// filtered by the verified session's property_id.
// ---------------------------------------------------------------------------

const REVIEW_COLUMNS =
  "id, property_id, section_id, kind, storage_path, mux_upload_id, mux_asset_id, mux_playback_id, status, created_at, ai_caption, ai_tags, ai_visible_items, sections!media_assets_section_id_property_id_fkey(name)";

type ReviewRow = MediaProcessingRow & {
  ai_caption: string | null;
  ai_tags: string[] | null;
  ai_visible_items: string[] | null;
  sections: { name: string } | null;
};

function toReviewQueueItem(row: ReviewRow): ReviewQueueItem {
  return {
    ...toMediaForProcessing(row),
    sectionName: row.sections?.name ?? "",
    aiCaption: row.ai_caption,
    aiTags: row.ai_tags ?? [],
    aiVisibleItems: row.ai_visible_items ?? [],
  };
}

export async function listReviewQueue(
  propertyId: string,
): Promise<ReviewQueueItem[]> {
  if (!UUID_PATTERN.test(propertyId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_assets")
    .select(REVIEW_COLUMNS)
    .eq("property_id", propertyId)
    .eq("status", "needs_review")
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => toReviewQueueItem(row as ReviewRow));
}

export async function countPendingReview(propertyId: string): Promise<number> {
  if (!UUID_PATTERN.test(propertyId)) return 0;
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("media_assets")
    .select("id", { count: "exact", head: true })
    .eq("property_id", propertyId)
    .eq("status", "needs_review")
    .is("deleted_at", null);
  if (error) throw error;
  return count ?? 0;
}

// Returns the updated row, or null when the media is not in needs_review
// (already reviewed, deleted, or not owned by this admin).
export async function approveMedia(
  propertyId: string,
  mediaId: string,
  caption: string,
  alt: string,
): Promise<MediaAsset | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_assets")
    .update({
      status: "published",
      caption,
      alt,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", mediaId)
    .eq("property_id", propertyId)
    .eq("status", "needs_review")
    .is("deleted_at", null)
    .select(MEDIA_COLUMNS);
  if (error) throw error;
  const row = (data ?? [])[0] as MediaRow | undefined;
  return row ? toMediaAsset(row) : null;
}

export async function rejectMedia(
  propertyId: string,
  mediaId: string,
): Promise<MediaAsset | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_assets")
    .update({
      status: "rejected",
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", mediaId)
    .eq("property_id", propertyId)
    .eq("status", "needs_review")
    .is("deleted_at", null)
    .select(MEDIA_COLUMNS);
  if (error) throw error;
  const row = (data ?? [])[0] as MediaRow | undefined;
  return row ? toMediaAsset(row) : null;
}

// Used to distinguish "already reviewed" from "not found" after a
// conditional update matched zero rows.
export async function mediaExistsForProperty(
  propertyId: string,
  mediaId: string,
): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_assets")
    .select("id")
    .eq("id", mediaId)
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

export async function getCoverMediaId(
  propertyId: string,
): Promise<string | null> {
  if (!UUID_PATTERN.test(propertyId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select("cover_media_id")
    .eq("id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data?.cover_media_id ?? null;
}

// Sets the cover only when the media is a published, non-deleted image of
// the property; the composite FK would reject a cross-property id anyway.
export async function setPropertyCover(
  propertyId: string,
  mediaId: string,
): Promise<boolean> {
  const supabase = await createClient();
  const { data: media, error: mediaError } = await supabase
    .from("media_assets")
    .select("id")
    .eq("id", mediaId)
    .eq("property_id", propertyId)
    .eq("kind", "image")
    .eq("status", "published")
    .is("deleted_at", null)
    .maybeSingle();
  if (mediaError) throw mediaError;
  if (!media) return false;
  const { data, error } = await supabase
    .from("properties")
    .update({ cover_media_id: mediaId })
    .eq("id", propertyId)
    .is("deleted_at", null)
    .select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}

// --- Guest reads: service role, always scoped to the session property ---

const GUEST_MEDIA_COLUMNS =
  "id, kind, caption, alt, storage_path, mux_playback_id, width, height";

type GuestMediaDbRow = {
  id: string;
  kind: MediaKind;
  caption: string | null;
  alt: string | null;
  storage_path: string | null;
  mux_playback_id: string | null;
  width: number | null;
  height: number | null;
};

function toGuestMediaRow(row: GuestMediaDbRow): GuestMediaRow {
  return {
    id: row.id,
    kind: row.kind,
    caption: row.caption,
    alt: row.alt,
    storagePath: row.storage_path,
    muxPlaybackId: row.mux_playback_id,
    width: row.width,
    height: row.height,
  };
}

export async function listGuestSectionMedia(
  propertyId: string,
  sectionId: string,
): Promise<GuestMediaRow[]> {
  if (!UUID_PATTERN.test(propertyId) || !UUID_PATTERN.test(sectionId)) {
    return [];
  }
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("media_assets")
    .select(GUEST_MEDIA_COLUMNS)
    .eq("property_id", propertyId)
    .eq("section_id", sectionId)
    .eq("status", "published")
    .is("deleted_at", null)
    .order("created_at", { ascending: true })
    .limit(50);
  if (error) throw error;
  return (data ?? []).map((row) => toGuestMediaRow(row as GuestMediaDbRow));
}

// Returns the cover media only when it is a published, non-deleted image.
export async function getGuestCoverMedia(
  propertyId: string,
): Promise<GuestMediaRow | null> {
  if (!UUID_PATTERN.test(propertyId)) return null;
  const supabase = createServiceRoleClient();
  const { data: property, error: propertyError } = await supabase
    .from("properties")
    .select("cover_media_id")
    .eq("id", propertyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (propertyError) throw propertyError;
  if (!property?.cover_media_id) return null;
  const { data, error } = await supabase
    .from("media_assets")
    .select(GUEST_MEDIA_COLUMNS)
    .eq("id", property.cover_media_id)
    .eq("property_id", propertyId)
    .eq("kind", "image")
    .eq("status", "published")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data ? toGuestMediaRow(data as GuestMediaDbRow) : null;
}

export async function createSignedReadUrls(
  paths: string[],
  expiresIn = 3600,
): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;
  const { data, error } = await mediaStorage().createSignedUrls(
    paths,
    expiresIn,
  );
  if (error || !data) return urls;
  for (const entry of data) {
    if (entry.path && entry.signedUrl) {
      urls.set(entry.path, entry.signedUrl);
    }
  }
  return urls;
}
