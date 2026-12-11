import * as Sentry from "@sentry/nextjs";
import { cron, NonRetriableError } from "inngest";

import {
  inngest,
  mediaUploadedEvent,
  mediaUploadedEventId,
} from "@/lib/inngest/client";
import { getMuxClient } from "@/lib/mux";
import { logger } from "@/lib/telemetry";
import { describeMedia } from "@/modules/ai/vision";
import type { MediaCaption } from "@/modules/ai/schema";

import {
  downloadObject,
  getCaptionContext,
  getMediaForProcessing,
  listIncomingObjects,
  listStuckUploaded,
  markFailed,
  markProcessing,
  removeObjects,
  saveCaption,
  saveVideoAsset,
} from "./repo";
import type { MediaForProcessing } from "./repo";
import { prepareVisionImage } from "./service";

const FUNCTION_ID = "media.process";
const MUX_WAIT_ROUNDS = 12;
const MUX_WAIT_TIMEOUT = "30m";
const INCOMING_MAX_AGE_MS = 24 * 60 * 60 * 1000;

type Described = {
  caption: MediaCaption | null;
  width: number | null;
  height: number | null;
};

async function describeWithVision(
  mediaId: string,
  propertyId: string,
  sectionId: string,
  buffer: Buffer,
): Promise<Described> {
  const prepared = await prepareVisionImage(buffer);
  const context = await getCaptionContext(propertyId, sectionId);
  const caption = await describeMedia({
    imageDataUrl: prepared.dataUrl,
    sectionName: context?.sectionName ?? "",
    sectionKind: context?.sectionKind ?? "inside",
    locale: context?.locale ?? "en",
  });
  if (!caption) {
    logger.warn("media processed without AI caption", { mediaId });
  }
  return { caption, width: prepared.width, height: prepared.height };
}

type MuxAsset = Awaited<
  ReturnType<
    NonNullable<ReturnType<typeof getMuxClient>>["video"]["assets"]["retrieve"]
  >
>;

// The Mux API is the source of truth: the webhook only wakes the waiting
// run, so a webhook that arrives before the wait starts only delays it.
async function fetchMuxAsset(
  media: MediaForProcessing,
): Promise<MuxAsset | null> {
  const mux = getMuxClient();
  if (!mux) throw new NonRetriableError("Mux is not configured");
  if (!media.muxUploadId) {
    throw new NonRetriableError("video media has no mux_upload_id");
  }
  const upload = await mux.video.uploads.retrieve(media.muxUploadId);
  if (
    upload.status === "errored" ||
    upload.status === "cancelled" ||
    upload.status === "timed_out"
  ) {
    throw new NonRetriableError(`Mux upload ${upload.status}`);
  }
  if (!upload.asset_id) return null;
  const asset = await mux.video.assets.retrieve(upload.asset_id);
  if (asset.status === "errored") {
    throw new NonRetriableError("Mux asset errored");
  }
  return asset;
}

// Runs after the last retry: the row leaves `processing` for good (`failed`
// with a short error) and the error reaches Sentry once.
export async function handleProcessMediaFailure(args: {
  mediaId?: string;
  error: Error;
}): Promise<void> {
  const message = (args.error?.message || "media processing failed").slice(
    0,
    500,
  );
  try {
    if (args.mediaId) await markFailed(args.mediaId, message);
  } catch (markError) {
    logger.error("markFailed failed", {
      mediaId: args.mediaId,
      error: markError,
    });
  }
  Sentry.captureException(args.error, {
    tags: {
      inngest_function: FUNCTION_ID,
      media_id: args.mediaId ?? "unknown",
    },
  });
  await Sentry.flush();
}

export const processMedia = inngest.createFunction(
  {
    id: FUNCTION_ID,
    retries: 4,
    concurrency: { limit: 5 },
    triggers: [mediaUploadedEvent],
    onFailure: async ({ event, error }) => {
      const original = event.data.event.data as
        { mediaId?: string } | undefined;
      await handleProcessMediaFailure({
        mediaId: original?.mediaId,
        error,
      });
    },
  },
  async ({ event, step }) => {
    const { mediaId, propertyId, sectionId } = event.data;

    const media = await step.run("load", async () => {
      const row = await getMediaForProcessing(mediaId);
      if (
        !row ||
        row.deletedAt ||
        row.propertyId !== propertyId ||
        row.sectionId !== sectionId ||
        (row.status !== "uploaded" && row.status !== "processing")
      ) {
        return null;
      }
      await markProcessing(mediaId);
      return row;
    });
    if (!media) return { skipped: true };

    let described: Described;

    if (media.kind === "image") {
      // A single step so the base64 image never passes between steps.
      described = await step.run("describe-image", async () => {
        const buffer = media.storagePath
          ? await downloadObject(media.storagePath)
          : null;
        if (!buffer) throw new NonRetriableError("storage object missing");
        return describeWithVision(mediaId, propertyId, sectionId, buffer);
      });
    } else {
      let asset = await step.run("check-mux", () => fetchMuxAsset(media));
      for (
        let round = 0;
        asset?.status !== "ready" && round < MUX_WAIT_ROUNDS;
        round++
      ) {
        // Wake on either terminal Mux event; the API recheck decides.
        await Promise.race([
          step.waitForEvent(`await-mux-ready-${round}`, {
            event: "mux.video.asset.ready",
            match: "data.mediaId",
            timeout: MUX_WAIT_TIMEOUT,
          }),
          step.waitForEvent(`await-mux-errored-${round}`, {
            event: "mux.video.asset.errored",
            match: "data.mediaId",
            timeout: MUX_WAIT_TIMEOUT,
          }),
        ]);
        asset = await step.run(`recheck-mux-${round}`, () =>
          fetchMuxAsset(media),
        );
      }
      if (!asset || asset.status !== "ready") {
        throw new Error("Mux asset still not ready after 6 hours");
      }

      const videoTrack = asset.tracks?.find((track) => track.type === "video");
      const playbackId =
        asset.playback_ids?.find((id) => id.policy === "public")?.id ?? null;

      await step.run("save-video-asset", () =>
        saveVideoAsset(mediaId, {
          muxAssetId: asset.id,
          muxPlaybackId: playbackId,
          width: videoTrack?.max_width ?? null,
          height: videoTrack?.max_height ?? null,
        }),
      );

      const videoCaption = await step.run("describe-video", async () => {
        if (!playbackId) {
          throw new NonRetriableError("Mux asset has no public playback id");
        }
        const response = await fetch(
          `https://image.mux.com/${playbackId}/thumbnail.jpg?width=1024`,
        );
        if (!response.ok) {
          throw new Error(`Mux thumbnail fetch failed: ${response.status}`);
        }
        const buffer = Buffer.from(await response.arrayBuffer());
        return describeWithVision(mediaId, propertyId, sectionId, buffer);
      });
      described = { ...videoCaption, width: null, height: null };
    }

    await step.run("save-caption", () =>
      saveCaption(mediaId, {
        aiCaption: described.caption?.caption ?? null,
        aiTags: described.caption?.tags ?? [],
        aiVisibleItems: described.caption?.visibleItems ?? [],
        ...(media.kind === "image"
          ? { width: described.width, height: described.height }
          : {}),
      }),
    );

    return { mediaId, status: "needs_review" };
  },
);

// Re-emits media.uploaded (same deterministic ids) for rows stuck in
// `uploaded` for over 10 minutes, backing up the best-effort finalize send.
export const sweepStuckMedia = inngest.createFunction(
  {
    id: "media.sweep-stuck",
    triggers: [cron("*/15 * * * *")],
  },
  async ({ step }) => {
    const stuck = await step.run("list-stuck", () => listStuckUploaded(100));
    if (stuck.length === 0) return { resent: 0 };
    await step.run("resend", () =>
      inngest.send(
        stuck.map((row) =>
          mediaUploadedEvent.create(
            {
              mediaId: row.id,
              propertyId: row.propertyId,
              sectionId: row.sectionId,
              kind: row.kind,
            },
            { id: mediaUploadedEventId(row.id) },
          ),
        ),
      ),
    );
    return { resent: stuck.length };
  },
);

// Deletes `incoming/` objects older than 24 h (uploads abandoned before
// finalize). Daily at 03:00 UTC, in batches of 100.
export const cleanupIncoming = inngest.createFunction(
  {
    id: "media.cleanup-incoming",
    triggers: [cron("0 3 * * *")],
  },
  async ({ step }) => {
    const objects = await step.run("list-incoming", () =>
      listIncomingObjects(),
    );
    const cutoff = Date.now() - INCOMING_MAX_AGE_MS;
    const stale = objects.filter((object) => {
      const createdAt = object.createdAt ? Date.parse(object.createdAt) : NaN;
      return Number.isFinite(createdAt) && createdAt < cutoff;
    });
    let deleted = 0;
    for (let i = 0; i < stale.length; i += 100) {
      const batch = stale.slice(i, i + 100).map((object) => object.path);
      deleted += await step.run(`delete-${i}`, async () => {
        await removeObjects(batch);
        return batch.length;
      });
    }
    return { deleted };
  },
);
