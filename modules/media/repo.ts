import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { createClient } from "@/lib/supabase/server";

import type { MediaAsset, MediaKind, MediaStatus } from "./schema";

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
