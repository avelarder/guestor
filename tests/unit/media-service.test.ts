import sharp from "sharp";
import { describe, expect, it } from "vitest";

import {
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
