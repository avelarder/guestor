import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const builder = () => {
    const b: Record<string, unknown> = {};
    for (const method of [
      "update",
      "select",
      "eq",
      "in",
      "is",
      "lt",
      "order",
      "limit",
      "maybeSingle",
    ]) {
      b[method] = vi.fn(() => b);
    }
    b.then = (resolve: (v: unknown) => void) =>
      Promise.resolve({ data: [], error: null }).then(resolve);
    return b as Record<string, ReturnType<typeof vi.fn>> & PromiseLike<unknown>;
  };
  const from = vi.fn();
  return { builder, from };
});

vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: vi.fn(() => ({ from: mocks.from })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

import {
  listGuestSectionMedia,
  markFailed,
  markProcessing,
} from "@/modules/media/repo";

const mediaId = "a0000000-0000-4000-8000-0000000000aa";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.from.mockImplementation(() => mocks.builder());
});

describe("status guards", () => {
  it("markProcessing only updates rows still uploaded or processing", async () => {
    const b = mocks.builder();
    mocks.from.mockImplementationOnce(() => b);
    await markProcessing(mediaId);
    expect(b.eq).toHaveBeenCalledWith("id", mediaId);
    expect(b.in).toHaveBeenCalledWith("status", ["uploaded", "processing"]);
    expect(b.is).toHaveBeenCalledWith("deleted_at", null);
  });

  it("markFailed never overwrites needs_review or published rows", async () => {
    const b = mocks.builder();
    mocks.from.mockImplementationOnce(() => b);
    await markFailed(mediaId, "boom");
    expect(b.update).toHaveBeenCalledWith({
      status: "failed",
      processing_error: "boom",
    });
    expect(b.eq).toHaveBeenCalledWith("id", mediaId);
    expect(b.in).toHaveBeenCalledWith("status", ["uploaded", "processing"]);
    expect(b.is).toHaveBeenCalledWith("deleted_at", null);
  });
});

describe("listGuestSectionMedia", () => {
  const propertyId = "a0000000-0000-4000-8000-0000000000bb";
  const sectionId = "a0000000-0000-4000-8000-0000000000cc";

  it("filters by property, section, published status and deleted_at", async () => {
    const b = mocks.builder();
    mocks.from.mockImplementationOnce(() => b);
    await listGuestSectionMedia(propertyId, sectionId);
    expect(mocks.from).toHaveBeenCalledWith("media_assets");
    expect(b.eq).toHaveBeenCalledWith("property_id", propertyId);
    expect(b.eq).toHaveBeenCalledWith("section_id", sectionId);
    expect(b.eq).toHaveBeenCalledWith("status", "published");
    expect(b.is).toHaveBeenCalledWith("deleted_at", null);
    expect(b.order).toHaveBeenCalledWith("created_at", { ascending: true });
    expect(b.limit).toHaveBeenCalledWith(50);
  });

  it("returns [] for malformed ids without querying", async () => {
    await listGuestSectionMedia("not-a-uuid", sectionId);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
