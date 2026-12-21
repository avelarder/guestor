import * as Sentry from "@sentry/nextjs";
import { cron } from "inngest";

import { env } from "@/lib/env";
import {
  inngest,
  knowledgeSavedEvent,
  mediaApprovedEvent,
} from "@/lib/inngest/client";
import { logger } from "@/lib/telemetry";

import { embedTexts } from "./embeddings";
import {
  buildItemDocument,
  buildMediaDocument,
  chunkDocument,
  hashContent,
  type IndexDocument,
} from "./indexing";
import {
  deleteKnowledgeChunks,
  getItemForIndexing,
  getMediaForIndexing,
  listIndexDrift,
  listSourceChunks,
  replaceKnowledgeChunks,
} from "./repo";

const ITEM_FUNCTION_ID = "knowledge.index";
const MEDIA_FUNCTION_ID = "media.index";
const RECONCILE_FUNCTION_ID = "index.reconcile";
const DRIFT_LIMIT = 200;

// Runs after the last retry. Existing chunks stay in place — the hourly
// reconciler re-queues the source from list_index_drift.
export async function handleIndexFailure(args: {
  functionId: string;
  sourceId?: string;
  error: Error;
}): Promise<void> {
  Sentry.captureException(args.error, {
    tags: {
      inngest_function: args.functionId,
      source_id: args.sourceId ?? "unknown",
    },
  });
  await Sentry.flush();
}

// Chunks the document and swaps the source's set in one RPC. Unchanged
// chunks keep their stored embedding (matched by content_hash); only new
// content costs an OpenAI call. Without a key the chunks are still
// written so full-text search works.
async function persistChunks(
  sourceType: "item" | "media",
  sourceId: string,
  document: IndexDocument,
): Promise<{ chunks: number }> {
  const contents = chunkDocument(document);
  const existing = await listSourceChunks(sourceType, sourceId);
  const reusable = new Map<string, number[]>();
  for (const chunk of existing) {
    if (chunk.embedding) reusable.set(chunk.contentHash, chunk.embedding);
  }
  const missing = contents.filter(
    (content) => !reusable.has(hashContent(content)),
  );
  const embeddings = await embedTexts(missing);
  if (embeddings === null && missing.length > 0) {
    logger.warn("indexing without embeddings: OPENAI_API_KEY not set", {
      sourceType,
      sourceId,
    });
  }
  let missingIndex = 0;
  const chunks = contents.map((content, index) => {
    const contentHash = hashContent(content);
    let embedding = reusable.get(contentHash) ?? null;
    if (!embedding) {
      embedding = embeddings?.[missingIndex] ?? null;
      missingIndex += 1;
    }
    return {
      chunk_index: index,
      content,
      content_hash: contentHash,
      embedding,
    };
  });
  const inserted = await replaceKnowledgeChunks(sourceType, sourceId, chunks);
  return { chunks: inserted };
}

export const indexKnowledgeItem = inngest.createFunction(
  {
    id: ITEM_FUNCTION_ID,
    retries: 4,
    concurrency: [{ limit: 5 }, { key: "event.data.itemId", limit: 1 }],
    debounce: { key: "event.data.itemId", period: "10s" },
    triggers: [knowledgeSavedEvent],
    onFailure: async ({ event, error }) => {
      const original = event.data.event.data as { itemId?: string } | undefined;
      await handleIndexFailure({
        functionId: ITEM_FUNCTION_ID,
        sourceId: original?.itemId,
        error,
      });
    },
  },
  async ({ event, step }) => {
    const { itemId } = event.data;
    // One step keeps the embedding vectors out of step boundaries.
    return step.run("index", async () => {
      const loaded = await getItemForIndexing(itemId);
      if (!loaded) {
        await deleteKnowledgeChunks("item", itemId);
        return { deleted: true };
      }
      const document = buildItemDocument(
        loaded.item,
        loaded.sectionName,
        loaded.locale,
      );
      return persistChunks("item", itemId, document);
    });
  },
);

export const indexMedia = inngest.createFunction(
  {
    id: MEDIA_FUNCTION_ID,
    retries: 4,
    concurrency: [{ limit: 5 }, { key: "event.data.mediaId", limit: 1 }],
    triggers: [mediaApprovedEvent],
    onFailure: async ({ event, error }) => {
      const original = event.data.event.data as
        { mediaId?: string } | undefined;
      await handleIndexFailure({
        functionId: MEDIA_FUNCTION_ID,
        sourceId: original?.mediaId,
        error,
      });
    },
  },
  async ({ event, step }) => {
    const { mediaId } = event.data;
    return step.run("index", async () => {
      const media = await getMediaForIndexing(mediaId);
      if (!media) {
        await deleteKnowledgeChunks("media", mediaId);
        return { deleted: true };
      }
      const document = buildMediaDocument(media, media.sectionName);
      return persistChunks("media", mediaId, document);
    });
  },
);

// Hourly safety net: re-queues live sources whose chunks are missing,
// stale or missing embeddings, and orphaned chunks whose source is gone.
export const reconcileIndex = inngest.createFunction(
  {
    id: RECONCILE_FUNCTION_ID,
    triggers: [cron("0 * * * *")],
  },
  async ({ step }) => {
    const drift = await step.run("list-drift", () =>
      listIndexDrift(DRIFT_LIMIT, Boolean(env.OPENAI_API_KEY)),
    );
    if (drift.length === 0) return { resent: 0, orphansDeleted: 0 };

    const events: (
      | ReturnType<typeof knowledgeSavedEvent.create>
      | ReturnType<typeof mediaApprovedEvent.create>
    )[] = [];
    const orphanMediaIds: string[] = [];
    for (const row of drift) {
      if (row.sourceType === "item") {
        events.push(
          knowledgeSavedEvent.create({
            itemId: row.sourceId,
            propertyId: row.propertyId,
          }),
        );
      } else if (row.sectionId && row.kind) {
        events.push(
          mediaApprovedEvent.create({
            mediaId: row.sourceId,
            propertyId: row.propertyId,
            sectionId: row.sectionId,
            kind: row.kind,
          }),
        );
      } else {
        // The media row itself is gone; no event can carry it.
        orphanMediaIds.push(row.sourceId);
      }
    }

    await step.run("resend", async () => {
      for (const mediaId of orphanMediaIds) {
        await deleteKnowledgeChunks("media", mediaId);
      }
      if (events.length > 0) await inngest.send(events);
    });
    return { resent: events.length, orphansDeleted: orphanMediaIds.length };
  },
);
