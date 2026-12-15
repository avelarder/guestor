import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

import {
  buildGalleryItems,
  InvalidImageError,
  prepareVisionImage,
  processImage,
} from "@/modules/media/service";
import { MAX_IMAGE_BYTES } from "@/modules/media/schema";

async function makeJpeg(
  width = 100,
  height = 50,
  options: { exif?: boolean; orientation?: number } = {},
): Promise<Buffer> {
  let pipeline = sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 200, g: 30, b: 30 },
    },
  }).jpeg();
  if (options.exif) {
    // sharp cannot write a GPS IFD; IFD0 tags still land inside the EXIF
    // blob, which is what the strip assertion relies on.
    pipeline = pipeline.withExif({
      IFD0: { Make: "TestCam", Copyright: "someone" },
    });
  }
  if (options.orientation) {
    pipeline = pipeline.withMetadata({ orientation: options.orientation });
  }
  return pipeline.toBuffer();
}

describe("processImage", () => {
  it("strips EXIF metadata from a JPEG", async () => {
    const input = await makeJpeg(100, 50, { exif: true });
    const inMeta = await sharp(input).metadata();
    expect(inMeta.exif).toBeDefined();

    const output = await processImage(input);
    expect(output.format).toBe("jpeg");
    expect(output.ext).toBe("jpg");
    expect(output.contentType).toBe("image/jpeg");

    const outMeta = await sharp(output.buffer).metadata();
    expect(outMeta.exif).toBeUndefined();
    expect(outMeta.format).toBe("jpeg");
  });

  it("applies EXIF orientation before re-encoding", async () => {
    const input = await makeJpeg(100, 50, { exif: true, orientation: 6 });
    const output = await processImage(input);
    const outMeta = await sharp(output.buffer).metadata();
    expect(outMeta.width).toBe(50);
    expect(outMeta.height).toBe(100);
    expect(outMeta.orientation).toBeUndefined();
    expect(outMeta.exif).toBeUndefined();
  });

  it("passes PNG through unchanged in format", async () => {
    const input = await sharp({
      create: {
        width: 20,
        height: 20,
        channels: 3,
        background: { r: 0, g: 200, b: 0 },
      },
    })
      .png()
      .toBuffer();
    const output = await processImage(input);
    expect(output.format).toBe("png");
    expect(output.contentType).toBe("image/png");
  });

  it("passes WebP through unchanged in format", async () => {
    const input = await sharp({
      create: {
        width: 20,
        height: 20,
        channels: 3,
        background: { r: 0, g: 0, b: 200 },
      },
    })
      .webp()
      .toBuffer();
    const output = await processImage(input);
    expect(output.format).toBe("webp");
    expect(output.contentType).toBe("image/webp");
  });

  it("rejects a text buffer renamed to an image", async () => {
    await expect(
      processImage(Buffer.from("this is not an image", "utf8")),
    ).rejects.toBeInstanceOf(InvalidImageError);
  });

  it("rejects buffers over the image size limit", async () => {
    const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1, 0);
    await expect(processImage(oversized)).rejects.toBeInstanceOf(
      InvalidImageError,
    );
  });
});

describe("prepareVisionImage", () => {
  it("downscales to at most 1024 px WebP and reports the original size", async () => {
    const input = await sharp({
      create: {
        width: 2000,
        height: 1000,
        channels: 3,
        background: { r: 10, g: 120, b: 200 },
      },
    })
      .jpeg()
      .toBuffer();
    const prepared = await prepareVisionImage(input);
    expect(prepared.width).toBe(2000);
    expect(prepared.height).toBe(1000);
    expect(prepared.dataUrl).toMatch(/^data:image\/webp;base64,/);
    const decoded = Buffer.from(
      prepared.dataUrl.replace(/^data:image\/webp;base64,/, ""),
      "base64",
    );
    const meta = await sharp(decoded).metadata();
    expect(meta.format).toBe("webp");
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(
      1024,
    );
  });
});

const storageMocks = vi.hoisted(() => ({
  createSignedUrl: vi.fn(),
}));

vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: vi.fn(() => ({
    storage: { from: vi.fn(() => storageMocks) },
  })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

describe("buildGalleryItems", () => {
  it("builds srcset images and mux videos, skipping unsigned rows", async () => {
    storageMocks.createSignedUrl.mockImplementation(
      async (_path: string, _exp: number, opts: { transform: unknown }) => {
        const width = (opts.transform as { width?: number }).width;
        if (_path === "p/s/unsigned.jpg") {
          return { data: null, error: { message: "nope" } };
        }
        return {
          data: { signedUrl: `https://signed/${_path}?w=${width}` },
          error: null,
        };
      },
    );

    const items = await buildGalleryItems([
      {
        id: "i1",
        kind: "image",
        caption: "Pool",
        alt: "Outdoor pool",
        storagePath: "p/s/pool.jpg",
        muxPlaybackId: null,
        width: 1600,
        height: 900,
      },
      {
        id: "i2",
        kind: "image",
        caption: "Gone",
        alt: "Gone",
        storagePath: "p/s/unsigned.jpg",
        muxPlaybackId: null,
        width: null,
        height: null,
      },
      {
        id: "v1",
        kind: "video",
        caption: "Tour",
        alt: "Video tour",
        storagePath: null,
        muxPlaybackId: "play123",
        width: 1920,
        height: 1080,
      },
      {
        id: "v2",
        kind: "video",
        caption: "No playback",
        alt: "No playback",
        storagePath: null,
        muxPlaybackId: null,
        width: null,
        height: null,
      },
    ]);

    expect(items).toHaveLength(2);
    const image = items[0]!;
    expect(image.kind).toBe("image");
    if (image.kind === "image") {
      expect(image.src).toBe("https://signed/p/s/pool.jpg?w=960");
      expect(image.srcSet).toBe(
        "https://signed/p/s/pool.jpg?w=960 960w, https://signed/p/s/pool.jpg?w=1920 1920w",
      );
      expect(image.sizes).toBe("(min-width: 768px) 50vw, 100vw");
      expect(image.width).toBe(1600);
      expect(image.height).toBe(900);
    }
    const video = items[1]!;
    expect(video.kind).toBe("video");
    if (video.kind === "video") {
      expect(video.src).toBe("https://stream.mux.com/play123.m3u8");
      expect(video.poster).toBe(
        "https://image.mux.com/play123/thumbnail.webp?width=960",
      );
    }
  });
});
