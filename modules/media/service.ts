import { randomUUID } from "node:crypto";

import sharp from "sharp";

import * as Sentry from "@sentry/nextjs";

import { env } from "@/lib/env";
import {
  inngest,
  mediaApprovedEvent,
  mediaApprovedEventId,
  mediaUploadedEvent,
  mediaUploadedEventId,
} from "@/lib/inngest/client";
import { getMuxClient } from "@/lib/mux";
import { logger } from "@/lib/telemetry";

import {
  createSignedUpload,
  createSignedVariantUrl,
  downloadObject,
  findMediaByMuxUploadId,
  insertMediaAsset,
  removeObjects,
  uploadObject,
} from "./repo";
import {
  type GalleryItem,
  type GuestMediaRow,
  MAX_IMAGE_BYTES,
} from "./schema";
import { getVariantTransform } from "./variants";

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

// Fits the image inside 1024 px as WebP for the vision model. Returns the
// data URL plus the pixel size of the original (EXIF orientation applied).
export async function prepareVisionImage(buffer: Buffer): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  const image = sharp(buffer, { limitInputPixels: 50_000_000 }).rotate();
  const metadata = await image.metadata();
  const resized = await image
    .resize({
      width: 1024,
      height: 1024,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 80 })
    .toBuffer();
  return {
    dataUrl: `data:image/webp;base64,${resized.toString("base64")}`,
    width: metadata.width ?? 0,
    height: metadata.height ?? 0,
  };
}

// Best effort: the sweeper cron re-emits for rows still `uploaded`, so a
// failed send must never fail the upload itself.
export async function emitMediaUploaded(input: {
  mediaId: string;
  propertyId: string;
  sectionId: string;
  kind: "image" | "video";
}): Promise<void> {
  try {
    await inngest.send(
      mediaUploadedEvent.create(
        {
          mediaId: input.mediaId,
          propertyId: input.propertyId,
          sectionId: input.sectionId,
          kind: input.kind,
        },
        { id: mediaUploadedEventId(input.mediaId) },
      ),
    );
  } catch (error) {
    logger.warn("media.uploaded send failed", {
      mediaId: input.mediaId,
      error,
    });
    Sentry.captureMessage("media.uploaded send failed", {
      level: "warning",
      extra: { mediaId: input.mediaId },
    });
  }
}

// Best effort, like media.uploaded: #19 reconciles from published rows, so
// a failed send must never fail the approve itself.
export async function emitMediaApproved(input: {
  mediaId: string;
  propertyId: string;
  sectionId: string;
  kind: "image" | "video";
}): Promise<void> {
  try {
    await inngest.send(
      mediaApprovedEvent.create(
        {
          mediaId: input.mediaId,
          propertyId: input.propertyId,
          sectionId: input.sectionId,
          kind: input.kind,
        },
        { id: mediaApprovedEventId(input.mediaId) },
      ),
    );
  } catch (error) {
    logger.warn("media.approved send failed", {
      mediaId: input.mediaId,
      error,
    });
    Sentry.captureMessage("media.approved send failed", {
      level: "warning",
      extra: { mediaId: input.mediaId },
    });
  }
}

const GALLERY_SIZES = "(min-width: 768px) 50vw, 100vw";

// Builds the guest gallery view model. Items whose signed URL cannot be
// produced and videos without a playback id are skipped.
export async function buildGalleryItems(
  rows: GuestMediaRow[],
): Promise<GalleryItem[]> {
  const items = await Promise.all(
    rows.map(async (row): Promise<GalleryItem | null> => {
      if (row.kind === "video") {
        if (!row.muxPlaybackId) return null;
        return {
          kind: "video",
          id: row.id,
          src: `https://stream.mux.com/${row.muxPlaybackId}.m3u8`,
          poster: `https://image.mux.com/${row.muxPlaybackId}/thumbnail.webp?width=960`,
          caption: row.caption,
          alt: row.alt ?? "",
        };
      }
      if (!row.storagePath) return null;
      const [medium, large] = await Promise.all([
        createSignedVariantUrl(
          row.storagePath,
          getVariantTransform("medium"),
          3600,
        ),
        createSignedVariantUrl(
          row.storagePath,
          getVariantTransform("large"),
          3600,
        ),
      ]);
      if (!medium || !large) return null;
      return {
        kind: "image",
        id: row.id,
        src: medium,
        srcSet: `${medium} 960w, ${large} 1920w`,
        sizes: GALLERY_SIZES,
        width: row.width,
        height: row.height,
        caption: row.caption,
        alt: row.alt ?? "",
      };
    }),
  );
  return items.filter((item) => item !== null);
}

// Teaser cover: the large variant of the property's published cover image,
// or null to keep the gradient placeholder.
export async function getTeaserCoverImage(
  cover: GuestMediaRow | null,
): Promise<{ src: string; alt: string } | null> {
  if (!cover || cover.kind !== "image" || !cover.storagePath) return null;
  const src = await createSignedVariantUrl(
    cover.storagePath,
    getVariantTransform("large"),
    3600,
  );
  if (!src) return null;
  return { src, alt: cover.alt ?? "" };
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
    await emitMediaUploaded({ mediaId, propertyId, sectionId, kind: "image" });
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
  if (existing) {
    await emitMediaUploaded({
      mediaId: existing.id,
      propertyId,
      sectionId,
      kind: "video",
    });
    return { mediaId: existing.id };
  }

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
      if (raced) {
        await emitMediaUploaded({
          mediaId: raced.id,
          propertyId,
          sectionId,
          kind: "video",
        });
        return { mediaId: raced.id };
      }
    }
    throw new UploadFailedError();
  }
  await emitMediaUploaded({ mediaId, propertyId, sectionId, kind: "video" });
  return { mediaId };
}
