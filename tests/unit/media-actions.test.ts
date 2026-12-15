import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const db = {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    order: vi.fn(),
    single: vi.fn(),
    maybeSingle: vi.fn(),
    then: undefined as unknown,
  };
  db.select.mockImplementation(() => db);
  db.insert.mockImplementation(() => db);
  db.update.mockImplementation(() => db);
  db.eq.mockImplementation(() => db);
  db.is.mockImplementation(() => db);
  db.order.mockImplementation(() => db);
  const listResult = { data: [] as unknown[] | null, error: null as unknown };
  (db as Record<string, unknown>).then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(listResult).then(resolve);

  const storage = {
    createSignedUploadUrl: vi.fn(),
    uploadToSignedUrl: vi.fn(),
    download: vi.fn(),
    upload: vi.fn(),
    remove: vi.fn(),
    createSignedUrls: vi.fn(),
  };

  return {
    db,
    listResult,
    storage,
    insertResult: { data: null as unknown, error: null as unknown },
    muxUploads: {
      create: vi.fn(),
      retrieve: vi.fn(),
    },
    muxClient: null as unknown,
    requireAdmin: vi.fn(async () => ({
      userId: "u1",
      admin: { id: "u1", name: "A", phone: null },
    })),
    revalidatePath: vi.fn(),
    refresh: vi.fn(),
  };
});

vi.mock("@/lib/auth", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth")>();
  return { ...original, requireAdmin: mocks.requireAdmin };
});

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ from: vi.fn(() => mocks.db) })),
}));

vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: vi.fn(() => ({
    from: vi.fn(() => mocks.db),
    storage: { from: vi.fn(() => mocks.storage) },
  })),
}));

vi.mock("@/lib/mux", () => ({
  getMuxClient: vi.fn(() => mocks.muxClient),
  isMuxConfigured: vi.fn(() => mocks.muxClient !== null),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
  refresh: mocks.refresh,
}));

import { inngest } from "@/lib/inngest/client";
import {
  approveMediaAction,
  createImageUpload,
  createVideoUpload,
  finalizeImageUpload,
  finalizeVideoUpload,
  rejectMediaAction,
  setCoverMediaAction,
} from "@/modules/media/actions";

const propertyId = "a0000000-0000-0000-0000-000000000010";
const sectionId = "a0000000-0000-0000-0000-000000000011";
const uploadId = "a0000000-0000-0000-0000-000000000099";

const propertyRow = {
  id: propertyId,
  slug: "casa-1a2b",
  name: "Casa",
  address: null,
  city: null,
  lat: null,
  lng: null,
  timezone: "UTC",
  default_locale: "en",
  wifi_ssid: null,
  wifi_secret_id: null,
  checkin_time: null,
  checkout_time: null,
};

const sectionRow = {
  id: sectionId,
  property_id: propertyId,
  name: "Kitchen",
  icon: null,
  kind: "inside",
  position: 0,
};

const validUploadRequest = {
  propertyId,
  sectionId,
  fileName: "photo.jpg",
  mimeType: "image/jpeg",
  size: 1024,
};

// The db mock answers maybeSingle calls in order: property, then section,
// then any extra lookup (e.g. mux_upload_id).
function ownedSection(extraRow: unknown = null) {
  mocks.db.maybeSingle
    .mockResolvedValueOnce({ data: propertyRow, error: null })
    .mockResolvedValueOnce({ data: sectionRow, error: null })
    .mockResolvedValue({ data: extraRow, error: null });
}

function foreignProperty() {
  mocks.db.maybeSingle.mockResolvedValue({ data: null, error: null });
}

let jpegBuffer: Buffer;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["x"] } as never);
  mocks.requireAdmin.mockResolvedValue({
    userId: "u1",
    admin: { id: "u1", name: "A", phone: null },
  });
  mocks.listResult.data = [];
  mocks.muxClient = null;
  // Drains leftover mockResolvedValueOnce entries from tests that queued
  // ownership rows but returned before reaching the DB.
  mocks.db.maybeSingle.mockReset();
  mocks.storage.createSignedUploadUrl.mockResolvedValue({
    data: {
      path: `incoming/${propertyId}/x`,
      token: "tok",
      signedUrl: "https://example/upload",
    },
    error: null,
  });
  mocks.storage.upload.mockResolvedValue({ data: {}, error: null });
  mocks.storage.remove.mockResolvedValue({ data: [], error: null });
  jpegBuffer ??= await sharp({
    create: {
      width: 20,
      height: 20,
      channels: 3,
      background: { r: 255, g: 0, b: 0 },
    },
  })
    .jpeg()
    .toBuffer();
  mocks.storage.download.mockResolvedValue({
    data: { arrayBuffer: async () => jpegBuffer },
    error: null,
  });
});

describe("createImageUpload", () => {
  it("returns errorNotFound for a foreign or missing property", async () => {
    foreignProperty();
    const state = await createImageUpload(validUploadRequest);
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
    expect(mocks.storage.createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("returns errorNotFound for a missing section", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const state = await createImageUpload(validUploadRequest);
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
  });

  it("rejects invalid input", async () => {
    const state = await createImageUpload({
      ...validUploadRequest,
      propertyId: "../escape",
    });
    expect(state.status).toBe("error");
    expect(mocks.storage.createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("rejects unsupported mime types and oversized files", async () => {
    ownedSection();
    expect(
      await createImageUpload({
        ...validUploadRequest,
        mimeType: "text/plain",
      }),
    ).toEqual({ status: "error", formError: "errorType" });

    ownedSection();
    expect(
      await createImageUpload({
        ...validUploadRequest,
        size: 16 * 1024 * 1024,
      }),
    ).toEqual({ status: "error", formError: "errorSizeImage" });
  });

  it("returns a signed upload target on success", async () => {
    ownedSection();
    const state = await createImageUpload(validUploadRequest);
    expect(state.status).toBe("success");
    expect(state.token).toBe("tok");
    expect(state.path).toMatch(/^incoming\//);
    expect(state.uploadId).toMatch(/^[0-9a-f-]{36}$/);
    expect(mocks.storage.createSignedUploadUrl).toHaveBeenCalledWith(
      expect.stringMatching(
        /^incoming\/a0000000-0000-0000-0000-000000000010\/[0-9a-f-]{36}$/,
      ),
    );
  });
});

describe("finalizeImageUpload", () => {
  const input = { propertyId, sectionId, uploadId };

  it("requires a uuid uploadId so the path cannot be traversed", async () => {
    ownedSection();
    const state = await finalizeImageUpload({
      ...input,
      uploadId: "../../x",
    });
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
    expect(mocks.storage.download).not.toHaveBeenCalled();
  });

  it("stores the processed image and inserts the media_assets row", async () => {
    ownedSection();
    const state = await finalizeImageUpload(input);
    expect(state).toEqual({ status: "success" });
    expect(mocks.storage.upload).toHaveBeenCalledWith(
      expect.stringMatching(
        /^a0000000-0000-0000-0000-000000000010\/a0000000-0000-0000-0000-000000000011\/[0-9a-f-]{36}\.jpg$/,
      ),
      expect.anything(),
      expect.objectContaining({ contentType: "image/jpeg" }),
    );
    expect(mocks.db.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        property_id: propertyId,
        section_id: sectionId,
        kind: "image",
        status: "uploaded",
      }),
    );
    // The incoming object is always deleted.
    expect(mocks.storage.remove).toHaveBeenCalledWith([
      `incoming/${propertyId}/${uploadId}`,
    ]);
    // media.uploaded is emitted with a deterministic id.
    expect(inngest.send).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "media.uploaded",
        id: expect.stringMatching(/^media\.uploaded-[0-9a-f-]{36}$/),
        data: expect.objectContaining({
          propertyId,
          sectionId,
          kind: "image",
        }),
      }),
    );
  });

  it("still succeeds when the media.uploaded send fails", async () => {
    ownedSection();
    vi.spyOn(inngest, "send").mockRejectedValue(new Error("inngest down"));
    const state = await finalizeImageUpload(input);
    expect(state).toEqual({ status: "success" });
  });

  it("rejects content that is not an image and still cleans up", async () => {
    ownedSection();
    mocks.storage.download.mockResolvedValue({
      data: {
        arrayBuffer: async () => Buffer.from("plain text", "utf8"),
      },
      error: null,
    });
    const state = await finalizeImageUpload(input);
    expect(state).toEqual({
      status: "error",
      formError: "errorInvalidImage",
    });
    expect(mocks.db.insert).not.toHaveBeenCalled();
    expect(mocks.storage.remove).toHaveBeenCalledWith([
      `incoming/${propertyId}/${uploadId}`,
    ]);
  });

  it("deletes the incoming object even when the download fails", async () => {
    ownedSection();
    mocks.storage.download.mockResolvedValue({ data: null, error: {} });
    const state = await finalizeImageUpload(input);
    expect(state).toEqual({
      status: "error",
      formError: "errorUploadFailed",
    });
    expect(mocks.storage.remove).toHaveBeenCalledWith([
      `incoming/${propertyId}/${uploadId}`,
    ]);
  });
});

describe("createVideoUpload", () => {
  const request = {
    propertyId,
    sectionId,
    fileName: "clip.mp4",
    mimeType: "video/mp4",
    size: 1024,
  };

  it("rejects video when Mux is not configured", async () => {
    ownedSection();
    const state = await createVideoUpload(request);
    expect(state).toEqual({
      status: "error",
      formError: "errorVideoUnavailable",
    });
    expect(mocks.muxUploads.create).not.toHaveBeenCalled();
  });

  it("creates a Mux direct upload when configured", async () => {
    mocks.muxClient = {
      video: { uploads: mocks.muxUploads },
    };
    mocks.muxUploads.create.mockResolvedValue({
      id: "mux-upload-1",
      url: "https://upload.mux.example/abc",
    });
    ownedSection();
    const state = await createVideoUpload(request);
    expect(state.status).toBe("success");
    expect(state.uploadId).toBe("mux-upload-1");
    expect(state.url).toBe("https://upload.mux.example/abc");
    expect(mocks.muxUploads.create).toHaveBeenCalledWith(
      expect.objectContaining({
        cors_origin: "https://example.com",
        new_asset_settings: expect.objectContaining({
          playback_policies: ["public"],
          passthrough: expect.stringMatching(
            /^a0000000-0000-0000-0000-000000000010:a0000000-0000-0000-0000-000000000011:[0-9a-f-]{36}$/,
          ),
        }),
      }),
    );
  });
});

describe("finalizeVideoUpload", () => {
  const input = { propertyId, sectionId, uploadId: "mux-upload-1" };
  const mediaId = "a0000000-0000-0000-0000-000000000077";

  function configuredMux(retrieved: unknown) {
    mocks.muxClient = { video: { uploads: mocks.muxUploads } };
    mocks.muxUploads.retrieve.mockResolvedValue(retrieved);
  }

  const retrievedOk = {
    id: "mux-upload-1",
    status: "waiting",
    asset_id: undefined,
    new_asset_settings: {
      passthrough: `${propertyId}:${sectionId}:${mediaId}`,
    },
  };

  it("rejects a passthrough that does not match property/section", async () => {
    configuredMux({
      ...retrievedOk,
      new_asset_settings: {
        passthrough: `b0000000-0000-0000-0000-000000000010:${sectionId}:${mediaId}`,
      },
    });
    ownedSection();
    const state = await finalizeVideoUpload(input);
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it("rejects errored uploads", async () => {
    configuredMux({ ...retrievedOk, status: "errored" });
    ownedSection();
    const state = await finalizeVideoUpload(input);
    expect(state).toEqual({
      status: "error",
      formError: "errorUploadFailed",
    });
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it("inserts the media_assets row for a valid upload", async () => {
    configuredMux({ ...retrievedOk, asset_id: "asset-9" });
    ownedSection();
    const state = await finalizeVideoUpload(input);
    expect(state).toEqual({ status: "success" });
    expect(mocks.db.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: mediaId,
        kind: "video",
        mux_upload_id: "mux-upload-1",
        mux_asset_id: "asset-9",
        status: "uploaded",
      }),
    );
    expect(inngest.send).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "media.uploaded",
        id: `media.uploaded-${mediaId}`,
        data: expect.objectContaining({ mediaId, kind: "video" }),
      }),
    );
  });

  it("is idempotent when the row already exists", async () => {
    configuredMux(retrievedOk);
    ownedSection({ id: mediaId });
    const state = await finalizeVideoUpload(input);
    expect(state).toEqual({ status: "success" });
    expect(mocks.db.insert).not.toHaveBeenCalled();
    // The existing return path also emits (the deterministic id dedupes).
    expect(inngest.send).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "media.uploaded",
        id: `media.uploaded-${mediaId}`,
      }),
    );
  });

  it("rejects video when Mux is not configured", async () => {
    ownedSection();
    const state = await finalizeVideoUpload(input);
    expect(state).toEqual({
      status: "error",
      formError: "errorVideoUnavailable",
    });
  });
});

describe("approveMediaAction", () => {
  const mediaId = "a0000000-0000-0000-0000-0000000000aa";
  const input = {
    propertyId,
    mediaId,
    caption: "The pool",
    alt: "Outdoor pool",
  };
  const mediaRow = {
    id: mediaId,
    property_id: propertyId,
    section_id: sectionId,
    kind: "image",
    storage_path: "p/s/x.jpg",
    mux_upload_id: null,
    mux_asset_id: null,
    mux_playback_id: null,
    status: "published",
  };

  function ownedProperty(extraRow: unknown = null) {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValue({ data: extraRow, error: null });
  }

  it("publishes the media and sends media.approved with the deterministic id", async () => {
    ownedProperty();
    mocks.listResult.data = [mediaRow];
    const state = await approveMediaAction(input);
    expect(state).toEqual({ status: "success" });
    expect(mocks.db.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "published",
        caption: "The pool",
        alt: "Outdoor pool",
        reviewed_at: expect.any(String),
      }),
    );
    expect(mocks.db.eq).toHaveBeenCalledWith("status", "needs_review");
    expect(inngest.send).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "media.approved",
        id: `media.approved-${mediaId}`,
        data: expect.objectContaining({
          mediaId,
          propertyId,
          sectionId,
          kind: "image",
        }),
      }),
    );
  });

  it("returns errorAlreadyReviewed when the media is no longer needs_review", async () => {
    ownedProperty({ id: mediaId });
    mocks.listResult.data = [];
    const state = await approveMediaAction(input);
    expect(state).toEqual({
      status: "error",
      formError: "errorAlreadyReviewed",
    });
    expect(inngest.send).not.toHaveBeenCalled();
  });

  it("returns errorNotFound for another admin's or a missing media", async () => {
    ownedProperty(null);
    mocks.listResult.data = [];
    const state = await approveMediaAction(input);
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
  });

  it("returns errorNotFound for malformed ids and errorInvalid for bad text", async () => {
    expect(await approveMediaAction({ ...input, mediaId: "no" })).toEqual({
      status: "error",
      formError: "errorNotFound",
    });
    ownedProperty();
    expect(await approveMediaAction({ ...input, caption: " " })).toEqual({
      status: "error",
      formError: "errorInvalid",
    });
  });

  it("still succeeds when the media.approved send fails", async () => {
    ownedProperty();
    mocks.listResult.data = [mediaRow];
    vi.spyOn(inngest, "send").mockRejectedValue(new Error("inngest down"));
    const state = await approveMediaAction(input);
    expect(state).toEqual({ status: "success" });
  });
});

describe("rejectMediaAction", () => {
  const mediaId = "a0000000-0000-0000-0000-0000000000ab";
  const input = { propertyId, mediaId };

  it("rejects a needs_review media without sending an event", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: propertyRow, error: null });
    mocks.listResult.data = [
      {
        id: mediaId,
        property_id: propertyId,
        section_id: sectionId,
        kind: "video",
        storage_path: null,
        mux_upload_id: "mux-1",
        mux_asset_id: "asset-1",
        mux_playback_id: "play-1",
        status: "rejected",
      },
    ];
    const state = await rejectMediaAction(input);
    expect(state).toEqual({ status: "success" });
    expect(mocks.db.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "rejected",
        reviewed_at: expect.any(String),
      }),
    );
    expect(inngest.send).not.toHaveBeenCalled();
  });

  it("returns errorAlreadyReviewed when already reviewed", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValue({ data: { id: mediaId }, error: null });
    mocks.listResult.data = [];
    const state = await rejectMediaAction(input);
    expect(state).toEqual({
      status: "error",
      formError: "errorAlreadyReviewed",
    });
  });
});

describe("setCoverMediaAction", () => {
  const mediaId = "a0000000-0000-0000-0000-0000000000ac";
  const input = { propertyId, sectionId, mediaId };

  it("sets the cover for a published image", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValue({ data: { id: mediaId }, error: null });
    mocks.listResult.data = [{ id: propertyId }];
    const state = await setCoverMediaAction(input);
    expect(state).toEqual({ status: "success" });
    expect(mocks.db.update).toHaveBeenCalledWith({ cover_media_id: mediaId });
  });

  it("rejects videos and non-published media", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValue({ data: null, error: null });
    const state = await setCoverMediaAction(input);
    expect(state).toEqual({ status: "error", formError: "errorNotCoverable" });
  });
});
