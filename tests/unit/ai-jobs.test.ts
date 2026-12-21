import { InngestTestEngine } from "@inngest/test";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getItemForIndexing: vi.fn(),
  getMediaForIndexing: vi.fn(),
  listSourceChunks: vi.fn(),
  replaceKnowledgeChunks: vi.fn(),
  deleteKnowledgeChunks: vi.fn(),
  listIndexDrift: vi.fn(),
  embedTexts: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  sentryFlush: vi.fn(),
  env: {
    OPENAI_API_KEY: undefined as string | undefined,
  },
}));

vi.mock("@/lib/env", () => ({ env: mocks.env }));

vi.mock("@/modules/ai/repo", () => ({
  getItemForIndexing: mocks.getItemForIndexing,
  getMediaForIndexing: mocks.getMediaForIndexing,
  listSourceChunks: mocks.listSourceChunks,
  replaceKnowledgeChunks: mocks.replaceKnowledgeChunks,
  deleteKnowledgeChunks: mocks.deleteKnowledgeChunks,
  listIndexDrift: mocks.listIndexDrift,
}));

vi.mock("@/modules/ai/embeddings", () => ({
  embedTexts: mocks.embedTexts,
}));

vi.mock("@sentry/nextjs", () => ({
  captureException: mocks.captureException,
  captureMessage: mocks.captureMessage,
  flush: mocks.sentryFlush,
}));

import { inngest } from "@/lib/inngest/client";
import {
  handleIndexFailure,
  indexKnowledgeItem,
  indexMedia,
  reconcileIndex,
} from "@/modules/ai/jobs";
import { hashContent } from "@/modules/ai/indexing";

const propertyId = "a0000000-0000-4000-8000-000000000010";
const sectionId = "a0000000-0000-4000-8000-000000000011";
const itemId = "a0000000-0000-4000-8000-000000000020";
const mediaId = "a0000000-0000-4000-8000-0000000000aa";

const knowledgeSaved = {
  name: "knowledge.saved",
  data: { itemId, propertyId },
};

const mediaApproved = {
  name: "media.approved",
  data: { mediaId, propertyId, sectionId, kind: "image" },
};

function item(overrides: Record<string, unknown> = {}) {
  return {
    id: itemId,
    propertyId,
    sectionId,
    type: "faq",
    title: "Wifi",
    bodyMd: "The password is on the fridge.",
    data: {},
    schedule: null,
    visibility: "public",
    checkinEssential: false,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function media(overrides: Record<string, unknown> = {}) {
  return {
    id: mediaId,
    propertyId,
    sectionId,
    kind: "image",
    caption: "A bright pool",
    alt: "The pool at noon",
    aiTags: ["pool"],
    aiVisibleItems: ["lounger"],
    sectionName: "Garden",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["x"] } as never);
  mocks.env.OPENAI_API_KEY = "sk-test";
  mocks.getItemForIndexing.mockResolvedValue({
    item: item(),
    sectionName: "Kitchen",
    locale: "en",
  });
  mocks.getMediaForIndexing.mockResolvedValue(media());
  mocks.listSourceChunks.mockResolvedValue([]);
  mocks.replaceKnowledgeChunks.mockResolvedValue(1);
  mocks.embedTexts.mockResolvedValue([[0.1, 0.1]]);
  mocks.listIndexDrift.mockResolvedValue([]);
});

describe("indexKnowledgeItem", () => {
  it("replaces chunks with embeddings for a live item", async () => {
    const { result, error } = await new InngestTestEngine({
      function: indexKnowledgeItem,
    }).execute({ events: [knowledgeSaved] });
    expect(error).toBeUndefined();
    expect(result).toEqual({ chunks: 1 });
    expect(mocks.replaceKnowledgeChunks).toHaveBeenCalledWith("item", itemId, [
      {
        chunk_index: 0,
        content: "Kitchen › Wifi\n\nThe password is on the fridge.",
        content_hash: hashContent(
          "Kitchen › Wifi\n\nThe password is on the fridge.",
        ),
        embedding: [0.1, 0.1],
      },
    ]);
  });

  it("reuses the stored embedding for unchanged chunks", async () => {
    const paragraphA = "a".repeat(1500);
    const paragraphB = "b".repeat(1500);
    const prefix = "Kitchen › Wifi";
    const chunkA = `${prefix}\n\n${paragraphA}`;
    const chunkB = `${prefix}\n\n${paragraphB}`;
    mocks.getItemForIndexing.mockResolvedValue({
      item: item({ bodyMd: `${paragraphA}\n\n${paragraphB}` }),
      sectionName: "Kitchen",
      locale: "en",
    });
    mocks.listSourceChunks.mockResolvedValue([
      { contentHash: hashContent(chunkA), embedding: [0.9] },
    ]);
    mocks.embedTexts.mockResolvedValue([[0.5]]);
    mocks.replaceKnowledgeChunks.mockResolvedValue(2);

    const { result, error } = await new InngestTestEngine({
      function: indexKnowledgeItem,
    }).execute({ events: [knowledgeSaved] });
    expect(error).toBeUndefined();
    expect(result).toEqual({ chunks: 2 });
    expect(mocks.embedTexts).toHaveBeenCalledWith([chunkB]);
    expect(mocks.replaceKnowledgeChunks).toHaveBeenCalledWith("item", itemId, [
      expect.objectContaining({ content: chunkA, embedding: [0.9] }),
      expect.objectContaining({ content: chunkB, embedding: [0.5] }),
    ]);
  });

  it("writes chunks with null embeddings when there is no API key", async () => {
    mocks.embedTexts.mockResolvedValue(null);
    const { result, error } = await new InngestTestEngine({
      function: indexKnowledgeItem,
    }).execute({ events: [knowledgeSaved] });
    expect(error).toBeUndefined();
    expect(result).toEqual({ chunks: 1 });
    expect(mocks.replaceKnowledgeChunks).toHaveBeenCalledWith("item", itemId, [
      expect.objectContaining({ embedding: null }),
    ]);
  });

  it("only deletes chunks when the item is gone", async () => {
    mocks.getItemForIndexing.mockResolvedValue(null);
    const { result, error } = await new InngestTestEngine({
      function: indexKnowledgeItem,
    }).execute({ events: [knowledgeSaved] });
    expect(error).toBeUndefined();
    expect(result).toEqual({ deleted: true });
    expect(mocks.deleteKnowledgeChunks).toHaveBeenCalledWith("item", itemId);
    expect(mocks.replaceKnowledgeChunks).not.toHaveBeenCalled();
    expect(mocks.embedTexts).not.toHaveBeenCalled();
  });
});

describe("indexMedia", () => {
  it("indexes a published media with the approved caption fields", async () => {
    const { result, error } = await new InngestTestEngine({
      function: indexMedia,
    }).execute({ events: [mediaApproved] });
    expect(error).toBeUndefined();
    expect(result).toEqual({ chunks: 1 });
    const chunks = mocks.replaceKnowledgeChunks.mock.calls[0]![2] as {
      content: string;
    }[];
    expect(mocks.replaceKnowledgeChunks).toHaveBeenCalledWith(
      "media",
      mediaId,
      expect.anything(),
    );
    expect(chunks[0]!.content).toContain("Garden › Photo");
    expect(chunks[0]!.content).toContain("A bright pool");
    expect(chunks[0]!.content).toContain("Alt: The pool at noon");
    expect(chunks[0]!.content).toContain("Tags: pool");
    expect(chunks[0]!.content).toContain("Visible items: lounger");
  });

  it("only deletes chunks when the media is not published", async () => {
    mocks.getMediaForIndexing.mockResolvedValue(null);
    const { result, error } = await new InngestTestEngine({
      function: indexMedia,
    }).execute({ events: [mediaApproved] });
    expect(error).toBeUndefined();
    expect(result).toEqual({ deleted: true });
    expect(mocks.deleteKnowledgeChunks).toHaveBeenCalledWith("media", mediaId);
    expect(mocks.replaceKnowledgeChunks).not.toHaveBeenCalled();
  });
});

describe("handleIndexFailure", () => {
  it("reports to Sentry with tags and flushes", async () => {
    const error = new Error("boom");
    await handleIndexFailure({
      functionId: "knowledge.index",
      sourceId: itemId,
      error,
    });
    expect(mocks.captureException).toHaveBeenCalledWith(error, {
      tags: { inngest_function: "knowledge.index", source_id: itemId },
    });
    expect(mocks.sentryFlush).toHaveBeenCalled();
  });
});

describe("reconcileIndex", () => {
  it("sends one event per drift row and passes the key flag", async () => {
    mocks.listIndexDrift.mockResolvedValue([
      {
        sourceType: "item",
        sourceId: itemId,
        propertyId,
        sectionId: null,
        kind: null,
      },
      {
        sourceType: "media",
        sourceId: mediaId,
        propertyId,
        sectionId,
        kind: "image",
      },
    ]);
    const { result } = await new InngestTestEngine({
      function: reconcileIndex,
    }).execute({ events: [{ name: "inngest/scheduled.timer", data: {} }] });
    expect(result).toEqual({ resent: 2, orphansDeleted: 0 });
    expect(mocks.listIndexDrift).toHaveBeenCalledWith(200, true);
    expect(inngest.send).toHaveBeenCalledWith([
      expect.objectContaining({
        name: "knowledge.saved",
        data: { itemId, propertyId },
      }),
      expect.objectContaining({
        name: "media.approved",
        data: { mediaId, propertyId, sectionId, kind: "image" },
      }),
    ]);
    const sent = (inngest.send as ReturnType<typeof vi.fn>).mock
      .calls[0]![0] as { id?: string }[];
    expect(sent.every((event) => event.id === undefined)).toBe(true);
  });

  it("passes false for the drift flag without an API key", async () => {
    mocks.env.OPENAI_API_KEY = undefined;
    await new InngestTestEngine({ function: reconcileIndex }).execute({
      events: [{ name: "inngest/scheduled.timer", data: {} }],
    });
    expect(mocks.listIndexDrift).toHaveBeenCalledWith(200, false);
  });

  it("deletes orphan media chunks the event schema cannot carry", async () => {
    mocks.listIndexDrift.mockResolvedValue([
      {
        sourceType: "media",
        sourceId: mediaId,
        propertyId,
        sectionId: null,
        kind: null,
      },
    ]);
    const { result } = await new InngestTestEngine({
      function: reconcileIndex,
    }).execute({ events: [{ name: "inngest/scheduled.timer", data: {} }] });
    expect(result).toEqual({ resent: 0, orphansDeleted: 1 });
    expect(mocks.deleteKnowledgeChunks).toHaveBeenCalledWith("media", mediaId);
    expect(inngest.send).not.toHaveBeenCalled();
  });

  it("sends nothing when there is no drift", async () => {
    const { result } = await new InngestTestEngine({
      function: reconcileIndex,
    }).execute({ events: [{ name: "inngest/scheduled.timer", data: {} }] });
    expect(result).toEqual({ resent: 0, orphansDeleted: 0 });
    expect(inngest.send).not.toHaveBeenCalled();
  });
});
