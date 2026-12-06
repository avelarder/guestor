import { randomUUID } from "node:crypto";

import sharp from "sharp";

import { env } from "@/lib/env";
import { getMuxClient } from "@/lib/mux";

import {
  createSignedUpload,
  downloadObject,
  findMediaByMuxUploadId,
  insertMediaAsset,
  removeObjects,
  uploadObject,
} from "./repo";
import { MAX_IMAGE_BYTES } from "./schema";

export class MediaNotFoundError extends Error {
  constructor() {
    super("media not found");
    this.name = "MediaNotFoundError";
  }
}

export class InvalidImageError extends Error {
  constructor() {
    super("not a supported image");
    this.name = "InvalidImageError";
  }
}

export class VideoUnavailableError extends Error {
  constructor() {
    super("video uploads are not configured");
    this.name = "VideoUnavailableError";
  }
}

export class UploadFailedError extends Error {
  constructor() {
    super("upload failed");
    this.name = "UploadFailedError";
  }
}

const SHARP_FORMATS = {
  jpeg: { ext: "jpg", contentType: "image/jpeg" },
  png: { ext: "png", contentType: "image/png" },
  webp: { ext: "webp", contentType: "image/webp" },
} as const;

type SharpFormat = keyof typeof SHARP_FORMATS;

export type ProcessedImage = {
  buffer: Buffer;
  format: SharpFormat;
  ext: string;
  contentType: string;
};

// Sniffs the real format (a renamed .txt fails here), applies EXIF
// orientation and re-encodes without any metadata (EXIF/GPS removed).
export async function processImage(buffer: Buffer): Promise<ProcessedImage> {
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new InvalidImageError();
  }
  let metadata: import("sharp").Metadata;
  try {
    metadata = await sharp(buffer, {
      limitInputPixels: 50_000_000,
    }).metadata();
  } catch {
    throw new InvalidImageError();
  }
  const format = metadata.format as SharpFormat | undefined;
  if (format !== "jpeg" && format !== "png" && format !== "webp") {
    throw new InvalidImageError();
  }
  let pipeline = sharp(buffer, { limitInputPixels: 50_000_000 }).rotate();
  if (format === "jpeg") pipeline = pipeline.jpeg({ quality: 90 });
  else if (format === "webp") pipeline = pipeline.webp({ quality: 90 });
  else pipeline = pipeline.png();
  const output = await pipeline.toBuffer();
  return {
    buffer: output,
    format,
    ext: SHARP_FORMATS[format].ext,
    contentType: SHARP_FORMATS[format].contentType,
  };
}

export async function createImageUploadTarget(propertyId: string): Promise<{
  uploadId: string;
  path: string;
  token: string;
}> {
  const uploadId = randomUUID();
  const path = `incoming/${propertyId}/${uploadId}`;
  const signed = await createSignedUpload(path);
  if (!signed) throw new UploadFailedError();
  return { uploadId, path: signed.path, token: signed.token };
}

export async function finalizeImageUpload(
  propertyId: string,
  sectionId: string,
  uploadId: string,
): Promise<{ mediaId: string }> {
  const incomingPath = `incoming/${propertyId}/${uploadId}`;
  let finalPath: string | null = null;
  try {
    const raw = await downloadObject(incomingPath);
    if (!raw) throw new UploadFailedError();
    const processed = await processImage(raw);
    const mediaId = randomUUID();
    finalPath = `${propertyId}/${sectionId}/${mediaId}.${processed.ext}`;
    await uploadObject(finalPath, processed.buffer, processed.contentType);
    try {
      await insertMediaAsset({
        id: mediaId,
        propertyId,
        sectionId,
        kind: "image",
        storagePath: finalPath,
      });
    } catch (error) {
      await removeObjects([finalPath]).catch(() => {});
      finalPath = null;
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: unknown }).code === "42501"
      ) {
        throw new MediaNotFoundError();
      }
      throw new UploadFailedError();
    }
    return { mediaId };
  } finally {
    await removeObjects([incomingPath]).catch(() => {});
  }
}

export async function createVideoUploadTarget(
  propertyId: string,
  sectionId: string,
): Promise<{ uploadId: string; url: string; mediaId: string }> {
  const mux = getMuxClient();
  if (!mux) throw new VideoUnavailableError();
  const mediaId = randomUUID();
  const upload = await mux.video.uploads.create({
    cors_origin: env.NEXT_PUBLIC_APP_URL,
    new_asset_settings: {
      playback_policies: ["public"],
      passthrough: `${propertyId}:${sectionId}:${mediaId}`,
    },
  });
  if (!upload.url) throw new UploadFailedError();
  return { uploadId: upload.id, url: upload.url, mediaId };
}

export async function finalizeVideoUpload(
  propertyId: string,
  sectionId: string,
  uploadId: string,
): Promise<{ mediaId: string }> {
  const mux = getMuxClient();
  if (!mux) throw new VideoUnavailableError();
  const upload = await mux.video.uploads.retrieve(uploadId);

  const passthrough = upload.new_asset_settings?.passthrough ?? "";
  const [passthroughProperty, passthroughSection, mediaId] =
    passthrough.split(":");
  if (
    passthroughProperty !== propertyId ||
    passthroughSection !== sectionId ||
    !mediaId
  ) {
    throw new MediaNotFoundError();
  }
  if (
    upload.status === "errored" ||
    upload.status === "cancelled" ||
    upload.status === "timed_out"
  ) {
    throw new UploadFailedError();
  }

  const existing = await findMediaByMuxUploadId(propertyId, uploadId);
  if (existing) return { mediaId: existing.id };

  try {
    await insertMediaAsset({
      id: mediaId,
      propertyId,
      sectionId,
      kind: "video",
      muxUploadId: uploadId,
      muxAssetId: upload.asset_id ?? null,
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === "23505"
    ) {
      const raced = await findMediaByMuxUploadId(propertyId, uploadId);
      if (raced) return { mediaId: raced.id };
    }
    throw new UploadFailedError();
  }
  return { mediaId };
}
