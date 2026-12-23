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

// No deterministic id: edits must not be deduplicated. The index job's
// per-item debounce coalesces rapid saves instead.
export const knowledgeSavedEvent = eventType("knowledge.saved", {
  schema: z.object({
    itemId: z.uuid(),
    propertyId: z.uuid(),
  }),
});

// Payload carries ids only — consumers (#29) load the question with the
// service role so the text never travels through the event bus.
export const questionUnansweredEvent = eventType("question.unanswered", {
  schema: z.object({
    unansweredId: z.uuid(),
    propertyId: z.uuid(),
    stayId: z.uuid(),
  }),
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
