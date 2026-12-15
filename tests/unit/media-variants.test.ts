import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createSignedUrl: vi.fn(),
}));

vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: vi.fn(() => ({
    storage: {
      from: vi.fn(() => ({ createSignedUrl: mocks.createSignedUrl })),
    },
  })),
}));

import { createSignedVariantUrl } from "@/modules/media/repo";
import { getVariantTransform, MEDIA_VARIANTS } from "@/modules/media/variants";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createSignedUrl.mockResolvedValue({
    data: { signedUrl: "https://signed.example/x" },
    error: null,
  });
});

describe("MEDIA_VARIANTS presets", () => {
  it("defines thumb, medium and large transforms", () => {
    expect(MEDIA_VARIANTS.thumb).toEqual({
      width: 320,
      height: 320,
      resize: "cover",
      quality: 75,
    });
    expect(MEDIA_VARIANTS.medium).toEqual({
      width: 960,
      resize: "contain",
      quality: 75,
    });
    expect(MEDIA_VARIANTS.large).toEqual({
      width: 1920,
      resize: "contain",
      quality: 75,
    });
    expect(getVariantTransform("thumb")).toBe(MEDIA_VARIANTS.thumb);
  });
});

describe("createSignedVariantUrl", () => {
  it("passes the transform options through to storage", async () => {
    const url = await createSignedVariantUrl(
      "p/s/m.jpg",
      getVariantTransform("thumb"),
      600,
    );
    expect(url).toBe("https://signed.example/x");
    expect(mocks.createSignedUrl).toHaveBeenCalledWith("p/s/m.jpg", 600, {
      transform: { width: 320, height: 320, resize: "cover", quality: 75 },
    });
  });

  it("returns null when signing fails", async () => {
    mocks.createSignedUrl.mockResolvedValue({ data: null, error: {} });
    expect(
      await createSignedVariantUrl("p/s/m.jpg", MEDIA_VARIANTS.large),
    ).toBeNull();
  });
});
