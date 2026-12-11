import { InngestTestEngine, mockCtx } from "@inngest/test";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getMediaForProcessing: vi.fn(),
  markProcessing: vi.fn(),
  saveVideoAsset: vi.fn(),
  saveCaption: vi.fn(),
  markFailed: vi.fn(),
  listStuckUploaded: vi.fn(),
  getCaptionContext: vi.fn(),
  listIncomingObjects: vi.fn(),
  downloadObject: vi.fn(),
  removeObjects: vi.fn(),
  describeMedia: vi.fn(),
  prepareVisionImage: vi.fn(),
  muxUploadsRetrieve: vi.fn(),
  muxAssetsRetrieve: vi.fn(),
  captureException: vi.fn(),
  sentryFlush: vi.fn(),
}));

vi.mock("@/modules/media/repo", () => ({
  MEDIA_BUCKET: "media",
  getMediaForProcessing: mocks.getMediaForProcessing,
  markProcessing: mocks.markProcessing,
  saveVideoAsset: mocks.saveVideoAsset,
  saveCaption: mocks.saveCaption,
  markFailed: mocks.markFailed,
  listStuckUploaded: mocks.listStuckUploaded,
  getCaptionContext: mocks.getCaptionContext,
  listIncomingObjects: mocks.listIncomingObjects,
  downloadObject: mocks.downloadObject,
  removeObjects: mocks.removeObjects,
}));

vi.mock("@/modules/media/service", () => ({
  prepareVisionImage: mocks.prepareVisionImage,
}));

vi.mock("@/modules/ai/vision", () => ({
  describeMedia: mocks.describeMedia,
}));

vi.mock("@/lib/mux", () => ({
  getMuxClient: vi.fn(() => ({
    video: {
      uploads: { retrieve: mocks.muxUploadsRetrieve },
      assets: { retrieve: mocks.muxAssetsRetrieve },
    },
  })),
  isMuxConfigured: vi.fn(() => true),
}));

vi.mock("@sentry/nextjs", () => ({
  captureException: mocks.captureException,
  flush: mocks.sentryFlush,
}));

import { inngest } from "@/lib/inngest/client";
import {
  cleanupIncoming,
  handleProcessMediaFailure,
  processMedia,
  sweepStuckMedia,
} from "@/modules/media/jobs";

const mediaId = "a0000000-0000-4000-8000-0000000000aa";
const propertyId = "a0000000-0000-4000-8000-000000000010";
const sectionId = "a0000000-0000-4000-8000-000000000011";

const mediaUploaded = {
  name: "media.uploaded",
  data: { mediaId, propertyId, sectionId, kind: "image" },
};

const videoUploaded = {
  name: "media.uploaded",
  data: { mediaId, propertyId, sectionId, kind: "video" },
};

function mediaRow(overrides: Record<string, unknown> = {}) {
  return {
    id: mediaId,
    propertyId,
    sectionId,
    kind: "image",
    storagePath: `${propertyId}/${sectionId}/${mediaId}.jpg`,
    muxUploadId: null,
    muxAssetId: null,
    muxPlaybackId: null,
    status: "uploaded",
    createdAt: new Date().toISOString(),
    deletedAt: null,
    ...overrides,
  };
}

function muxReadyEvent() {
  return {
    name: "mux.video.asset.ready",
    data: {
      mediaId,
      propertyId,
      sectionId,
      muxAssetId: "mux-asset-1",
      muxUploadId: "up-1",
    },
  };
}

function muxErroredEvent() {
  return {
    name: "mux.video.asset.errored",
    data: {
      mediaId,
      propertyId,
      sectionId,
      muxAssetId: "mux-asset-1",
      muxUploadId: "up-1",
    },
  };
}

function readyAsset() {
  return {
    id: "mux-asset-1",
    status: "ready",
    tracks: [{ type: "video", max_width: 1920, max_height: 1080 }],
    playback_ids: [{ id: "playback-1", policy: "public" }],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["x"] } as never);
  mocks.getCaptionContext.mockResolvedValue({
    sectionName: "Kitchen",
    sectionKind: "inside",
    locale: "en",
  });
  mocks.prepareVisionImage.mockResolvedValue({
    dataUrl: "data:image/webp;base64,AAA",
    width: 4000,
    height: 3000,
  });
  mocks.describeMedia.mockResolvedValue({
    caption: "A bright kitchen",
    tags: ["kitchen", "bright"],
    visibleItems: ["oven", "kettle"],
  });
  mocks.downloadObject.mockResolvedValue(Buffer.from("image-bytes"));
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    })),
  );
});

describe("processMedia: images", () => {
  it("ends in needs_review with caption, tags, items and dimensions", async () => {
    mocks.getMediaForProcessing.mockResolvedValue(mediaRow());
    const { result, error } = await new InngestTestEngine({
      function: processMedia,
    }).execute({ events: [mediaUploaded] });
    expect(error).toBeUndefined();
    expect(result).toEqual({ mediaId, status: "needs_review" });
    expect(mocks.markProcessing).toHaveBeenCalledWith(mediaId);
    expect(mocks.describeMedia).toHaveBeenCalledWith(
      expect.objectContaining({
        imageDataUrl: "data:image/webp;base64,AAA",
        sectionName: "Kitchen",
        sectionKind: "inside",
        locale: "en",
      }),
    );
    expect(mocks.saveCaption).toHaveBeenCalledWith(
      mediaId,
      expect.objectContaining({
        aiCaption: "A bright kitchen",
        aiTags: ["kitchen", "bright"],
        aiVisibleItems: ["oven", "kettle"],
        width: 4000,
        height: 3000,
      }),
    );
  });

  it("reaches needs_review with empty AI fields when no caption is produced", async () => {
    mocks.getMediaForProcessing.mockResolvedValue(mediaRow());
    mocks.describeMedia.mockResolvedValue(null);
    const { result, error } = await new InngestTestEngine({
      function: processMedia,
    }).execute({ events: [mediaUploaded] });
    expect(error).toBeUndefined();
    expect(result).toEqual({ mediaId, status: "needs_review" });
    expect(mocks.saveCaption).toHaveBeenCalledWith(
      mediaId,
      expect.objectContaining({
        aiCaption: null,
        aiTags: [],
        aiVisibleItems: [],
      }),
    );
  });

  it("fails non-retriably when the storage object is missing", async () => {
    mocks.getMediaForProcessing.mockResolvedValue(mediaRow());
    mocks.downloadObject.mockResolvedValue(null);
    const { error } = await new InngestTestEngine({
      function: processMedia,
    }).execute({ events: [mediaUploaded] });
    expect(error).toBeTruthy();
    expect((error as { message: string }).message).toMatch(
      /storage object missing/,
    );
    expect(mocks.saveCaption).not.toHaveBeenCalled();
  });
});

describe("processMedia: skips", () => {
  it.each([
    ["missing row", null],
    ["deleted row", mediaRow({ deletedAt: new Date().toISOString() })],
    ["needs_review row", mediaRow({ status: "needs_review" })],
    ["published row", mediaRow({ status: "published" })],
    [
      "row of another property",
      mediaRow({ propertyId: "a0000000-0000-4000-8000-000000000099" }),
    ],
  ])("skips %s without error", async (_name, row) => {
    mocks.getMediaForProcessing.mockResolvedValue(row);
    const { result, error } = await new InngestTestEngine({
      function: processMedia,
    }).execute({ events: [mediaUploaded] });
    expect(error).toBeUndefined();
    expect(result).toEqual({ skipped: true });
    expect(mocks.markProcessing).not.toHaveBeenCalled();
    expect(mocks.saveCaption).not.toHaveBeenCalled();
  });
});

describe("processMedia: videos", () => {
  // step.waitForEvent is stubbed: a fulfilled waitForEvent op can't be
  // produced by @inngest/test (the mocked result is re-validated against the
  // awaited event's schema and always fails), so the wait resolves directly.
  function engineWaitingForMux(event: unknown = muxReadyEvent()) {
    return new InngestTestEngine({
      function: processMedia,
      transformCtx: (rawCtx) => {
        const ctx = mockCtx(rawCtx);
        const waitForEvent = ctx.step.waitForEvent as unknown as {
          mockResolvedValue: (value: unknown) => void;
        };
        waitForEvent.mockResolvedValue(event);
        return ctx;
      },
    });
  }

  function videoRow() {
    return mediaRow({ kind: "video", storagePath: null, muxUploadId: "up-1" });
  }

  it("saves the asset and caption when ready on the first check", async () => {
    mocks.getMediaForProcessing.mockResolvedValue(videoRow());
    mocks.muxUploadsRetrieve.mockResolvedValue({
      status: "asset_created",
      asset_id: "mux-asset-1",
    });
    mocks.muxAssetsRetrieve.mockResolvedValue(readyAsset());
    const { result, error } = await new InngestTestEngine({
      function: processMedia,
    }).execute({ events: [videoUploaded] });
    expect(error).toBeUndefined();
    expect(result).toEqual({ mediaId, status: "needs_review" });
    expect(mocks.saveVideoAsset).toHaveBeenCalledWith(mediaId, {
      muxAssetId: "mux-asset-1",
      muxPlaybackId: "playback-1",
      width: 1920,
      height: 1080,
    });
    expect(fetch).toHaveBeenCalledWith(
      "https://image.mux.com/playback-1/thumbnail.jpg?width=1024",
    );
    expect(mocks.saveCaption).toHaveBeenCalledWith(
      mediaId,
      expect.objectContaining({ aiCaption: "A bright kitchen" }),
    );
  });

  it("waits for the ready webhook then re-checks the Mux API", async () => {
    mocks.getMediaForProcessing.mockResolvedValue(videoRow());
    mocks.muxUploadsRetrieve.mockResolvedValue({
      status: "asset_created",
      asset_id: "mux-asset-1",
    });
    mocks.muxAssetsRetrieve
      .mockResolvedValueOnce({ id: "mux-asset-1", status: "preparing" })
      .mockResolvedValue(readyAsset());
    const { result, error } = await engineWaitingForMux().execute({
      events: [videoUploaded],
    });
    expect(error).toBeUndefined();
    expect(result).toEqual({ mediaId, status: "needs_review" });
    expect(mocks.muxAssetsRetrieve).toHaveBeenCalledTimes(2);
  });

  it("wakes on the errored webhook and fails non-retriably on recheck", async () => {
    mocks.getMediaForProcessing.mockResolvedValue(videoRow());
    mocks.muxUploadsRetrieve.mockResolvedValue({
      status: "asset_created",
      asset_id: "mux-asset-1",
    });
    mocks.muxAssetsRetrieve
      .mockResolvedValueOnce({ id: "mux-asset-1", status: "preparing" })
      .mockResolvedValue({ id: "mux-asset-1", status: "errored" });
    const { error } = await engineWaitingForMux(muxErroredEvent()).execute({
      events: [videoUploaded],
    });
    expect(error).toBeTruthy();
    expect((error as { message: string }).message).toMatch(/errored/);
    expect(mocks.saveVideoAsset).not.toHaveBeenCalled();
    expect(mocks.saveCaption).not.toHaveBeenCalled();
  });

  it("fails non-retriably when the asset errors", async () => {
    mocks.getMediaForProcessing.mockResolvedValue(videoRow());
    mocks.muxUploadsRetrieve.mockResolvedValue({
      status: "asset_created",
      asset_id: "mux-asset-1",
    });
    mocks.muxAssetsRetrieve.mockResolvedValue({
      id: "mux-asset-1",
      status: "errored",
    });
    const { error } = await new InngestTestEngine({
      function: processMedia,
    }).execute({ events: [videoUploaded] });
    expect(error).toBeTruthy();
    expect((error as { message: string }).message).toMatch(/errored/);
    expect(mocks.saveVideoAsset).not.toHaveBeenCalled();
  });

  it("fails non-retriably when Mux is not configured", async () => {
    mocks.getMediaForProcessing.mockResolvedValue(videoRow());
    const muxModule = await import("@/lib/mux");
    vi.mocked(muxModule.getMuxClient).mockReturnValueOnce(null);
    const { error } = await new InngestTestEngine({
      function: processMedia,
    }).execute({ events: [videoUploaded] });
    expect(error).toBeTruthy();
    expect((error as { message: string }).message).toMatch(
      /Mux is not configured/,
    );
  });

  it("fails when the asset never becomes ready", async () => {
    mocks.getMediaForProcessing.mockResolvedValue(videoRow());
    mocks.muxUploadsRetrieve.mockResolvedValue({
      status: "asset_created",
      asset_id: "mux-asset-1",
    });
    mocks.muxAssetsRetrieve.mockResolvedValue({
      id: "mux-asset-1",
      status: "preparing",
    });
    const { error } = await engineWaitingForMux().execute({
      events: [videoUploaded],
    });
    expect(error).toBeTruthy();
    expect((error as { message: string }).message).toMatch(/not ready/);
  });
});

describe("handleProcessMediaFailure", () => {
  it("marks the media failed and reports to Sentry with tags", async () => {
    const error = new Error("boom");
    await handleProcessMediaFailure({ mediaId, error });
    expect(mocks.markFailed).toHaveBeenCalledWith(mediaId, "boom");
    expect(mocks.captureException).toHaveBeenCalledWith(
      error,
      expect.objectContaining({
        tags: { inngest_function: "media.process", media_id: mediaId },
      }),
    );
    expect(mocks.sentryFlush).toHaveBeenCalled();
  });

  it("truncates long error messages to 500 chars", async () => {
    const error = new Error("x".repeat(1000));
    await handleProcessMediaFailure({ mediaId, error });
    expect(mocks.markFailed).toHaveBeenCalledWith(mediaId, "x".repeat(500));
  });
});

describe("sweepStuckMedia", () => {
  it("re-sends media.uploaded with the deterministic ids", async () => {
    mocks.listStuckUploaded.mockResolvedValue([
      mediaRow({ id: mediaId, kind: "image" }),
      mediaRow({
        id: "a0000000-0000-4000-8000-0000000000bb",
        kind: "video",
      }),
    ]);
    const { result } = await new InngestTestEngine({
      function: sweepStuckMedia,
    }).execute({ events: [{ name: "inngest/scheduled.timer", data: {} }] });
    expect(result).toEqual({ resent: 2 });
    expect(inngest.send).toHaveBeenCalledWith([
      expect.objectContaining({
        name: "media.uploaded",
        id: `media.uploaded-${mediaId}`,
      }),
      expect.objectContaining({
        name: "media.uploaded",
        id: "media.uploaded-a0000000-0000-4000-8000-0000000000bb",
      }),
    ]);
  });

  it("sends nothing when no rows are stuck", async () => {
    mocks.listStuckUploaded.mockResolvedValue([]);
    const { result } = await new InngestTestEngine({
      function: sweepStuckMedia,
    }).execute({ events: [{ name: "inngest/scheduled.timer", data: {} }] });
    expect(result).toEqual({ resent: 0 });
    expect(inngest.send).not.toHaveBeenCalled();
  });
});

describe("cleanupIncoming", () => {
  const old = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
  const recent = new Date(Date.now() - 60 * 1000).toISOString();

  it("deletes only incoming objects older than 24 h", async () => {
    mocks.listIncomingObjects.mockResolvedValue([
      { path: "incoming/p/old-1", createdAt: old },
      { path: "incoming/p/new-1", createdAt: recent },
      { path: "incoming/p/old-2", createdAt: old },
    ]);
    const { result } = await new InngestTestEngine({
      function: cleanupIncoming,
    }).execute({ events: [{ name: "inngest/scheduled.timer", data: {} }] });
    expect(result).toEqual({ deleted: 2 });
    expect(mocks.removeObjects).toHaveBeenCalledWith([
      "incoming/p/old-1",
      "incoming/p/old-2",
    ]);
  });
});
