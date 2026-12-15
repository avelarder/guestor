import { z } from "zod";

export const IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];

export const VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
] as const;
export type VideoMimeType = (typeof VIDEO_MIME_TYPES)[number];

export const ACCEPTED_MIME_TYPES = [
  ...IMAGE_MIME_TYPES,
  ...VIDEO_MIME_TYPES,
] as const;

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;
export const MAX_FILES_PER_BATCH = 10;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isImageMimeType(mimeType: string): boolean {
  return (IMAGE_MIME_TYPES as readonly string[]).includes(mimeType);
}

export function isVideoMimeType(mimeType: string): boolean {
  return (VIDEO_MIME_TYPES as readonly string[]).includes(mimeType);
}

export const uploadRequestSchema = z.object({
  propertyId: z.string().regex(UUID_PATTERN, "errorNotFound"),
  sectionId: z.string().regex(UUID_PATTERN, "errorNotFound"),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().min(1),
  size: z.number().int().nonnegative(),
});

export type UploadRequestInput = z.infer<typeof uploadRequestSchema>;

export const finalizeImageSchema = z.object({
  propertyId: z.string().regex(UUID_PATTERN, "errorNotFound"),
  sectionId: z.string().regex(UUID_PATTERN, "errorNotFound"),
  uploadId: z.string().regex(UUID_PATTERN, "errorNotFound"),
});

export type FinalizeImageInput = z.infer<typeof finalizeImageSchema>;

export const finalizeVideoSchema = z.object({
  propertyId: z.string().regex(UUID_PATTERN, "errorNotFound"),
  sectionId: z.string().regex(UUID_PATTERN, "errorNotFound"),
  uploadId: z.string().min(1).max(255),
});

export type FinalizeVideoInput = z.infer<typeof finalizeVideoSchema>;

// Client-side pre-check; the server validates again at finalize.
// Returns an i18n key for the media namespace, or null when acceptable.
export function validateFile(file: {
  type: string;
  size: number;
}): "errorType" | "errorSizeImage" | "errorSizeVideo" | null {
  if (isImageMimeType(file.type)) {
    return file.size > MAX_IMAGE_BYTES ? "errorSizeImage" : null;
  }
  if (isVideoMimeType(file.type)) {
    return file.size > MAX_VIDEO_BYTES ? "errorSizeVideo" : null;
  }
  return "errorType";
}

export type MediaKind = "image" | "video";
export type MediaStatus =
  | "uploaded"
  | "processing"
  | "needs_review"
  | "published"
  | "rejected"
  | "failed";

export type MediaAsset = {
  id: string;
  propertyId: string;
  sectionId: string;
  kind: MediaKind;
  storagePath: string | null;
  muxUploadId: string | null;
  muxAssetId: string | null;
  muxPlaybackId: string | null;
  status: MediaStatus;
};
