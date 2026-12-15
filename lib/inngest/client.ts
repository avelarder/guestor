import { eventType, Inngest } from "inngest";
import { z } from "zod";

const mediaUploadedSchema = z.object({
  mediaId: z.uuid(),
  propertyId: z.uuid(),
  sectionId: z.uuid(),
  kind: z.enum(["image", "video"]),
});

const muxAssetSchema = z.object({
  mediaId: z.uuid(),
  propertyId: z.uuid(),
  sectionId: z.uuid(),
  muxAssetId: z.string(),
  muxUploadId: z.string(),
});

export const mediaUploadedEvent = eventType("media.uploaded", {
  schema: mediaUploadedSchema,
});

export const mediaApprovedEvent = eventType("media.approved", {
  schema: mediaUploadedSchema,
});

export const muxVideoAssetReadyEvent = eventType("mux.video.asset.ready", {
  schema: muxAssetSchema,
});

export const muxVideoAssetErroredEvent = eventType("mux.video.asset.errored", {
  schema: muxAssetSchema,
});

export function mediaUploadedEventId(mediaId: string): string {
  return `media.uploaded-${mediaId}`;
}

export function mediaApprovedEventId(mediaId: string): string {
  return `media.approved-${mediaId}`;
}

export function muxEventId(muxEventId: string): string {
  return `mux-${muxEventId}`;
}

export const inngest = new Inngest({ id: "guest-onboarding" });
