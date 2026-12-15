import { describe, expect, it } from "vitest";

import {
  approveMediaSchema,
  rejectMediaSchema,
  setCoverSchema,
  ACCEPTED_MIME_TYPES,
  IMAGE_MIME_TYPES,
  isImageMimeType,
  isVideoMimeType,
  MAX_FILES_PER_BATCH,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  uploadRequestSchema,
  VIDEO_MIME_TYPES,
  validateFile,
} from "@/modules/media/schema";

describe("media schema constants", () => {
  it("accepts jpeg, png and webp images", () => {
    expect(IMAGE_MIME_TYPES).toEqual(["image/jpeg", "image/png", "image/webp"]);
  });

  it("accepts mp4, quicktime and webm videos", () => {
    expect(VIDEO_MIME_TYPES).toEqual([
      "video/mp4",
      "video/quicktime",
      "video/webm",
    ]);
  });

  it("covers all accepted types", () => {
    expect(ACCEPTED_MIME_TYPES).toHaveLength(6);
  });

  it("limits batches to 10 files", () => {
    expect(MAX_FILES_PER_BATCH).toBe(10);
  });

  it("limits images to 15 MiB and videos to 1 GiB", () => {
    expect(MAX_IMAGE_BYTES).toBe(15 * 1024 * 1024);
    expect(MAX_VIDEO_BYTES).toBe(1024 * 1024 * 1024);
  });
});

describe("validateFile", () => {
  it("accepts an allowed image under the limit", () => {
    expect(validateFile({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(validateFile({ type: "image/png", size: 1000 })).toBeNull();
    expect(validateFile({ type: "image/webp", size: 1000 })).toBeNull();
  });

  it("accepts an allowed video under the limit", () => {
    expect(validateFile({ type: "video/mp4", size: 1000 })).toBeNull();
    expect(validateFile({ type: "video/quicktime", size: 1000 })).toBeNull();
    expect(validateFile({ type: "video/webm", size: 1000 })).toBeNull();
  });

  it("rejects unknown types", () => {
    expect(validateFile({ type: "image/heic", size: 1000 })).toBe("errorType");
    expect(validateFile({ type: "text/plain", size: 1000 })).toBe("errorType");
    expect(validateFile({ type: "image/gif", size: 1000 })).toBe("errorType");
  });

  it("rejects an image over 15 MiB", () => {
    expect(
      validateFile({ type: "image/jpeg", size: MAX_IMAGE_BYTES + 1 }),
    ).toBe("errorSizeImage");
  });

  it("rejects a video over 1 GiB", () => {
    expect(validateFile({ type: "video/mp4", size: MAX_VIDEO_BYTES + 1 })).toBe(
      "errorSizeVideo",
    );
  });
});

describe("mime helpers", () => {
  it("classifies image and video types", () => {
    expect(isImageMimeType("image/jpeg")).toBe(true);
    expect(isImageMimeType("video/mp4")).toBe(false);
    expect(isVideoMimeType("video/mp4")).toBe(true);
    expect(isVideoMimeType("image/png")).toBe(false);
  });
});

describe("uploadRequestSchema", () => {
  const valid = {
    propertyId: "a0000000-0000-0000-0000-000000000010",
    sectionId: "a0000000-0000-0000-0000-000000000011",
    fileName: "photo.jpg",
    mimeType: "image/jpeg",
    size: 1234,
  };

  it("accepts a valid request", () => {
    expect(uploadRequestSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects non-uuid ids", () => {
    expect(
      uploadRequestSchema.safeParse({ ...valid, propertyId: "../x" }).success,
    ).toBe(false);
    expect(
      uploadRequestSchema.safeParse({ ...valid, sectionId: "nope" }).success,
    ).toBe(false);
  });

  it("rejects empty file names and negative sizes", () => {
    expect(
      uploadRequestSchema.safeParse({ ...valid, fileName: " " }).success,
    ).toBe(false);
    expect(uploadRequestSchema.safeParse({ ...valid, size: -1 }).success).toBe(
      false,
    );
  });
});

describe("approveMediaSchema", () => {
  const valid = {
    propertyId: "a0000000-0000-0000-0000-000000000010",
    mediaId: "a0000000-0000-0000-0000-0000000000aa",
    caption: "The pool",
    alt: "Outdoor pool",
  };

  it("accepts a valid approve input", () => {
    expect(approveMediaSchema.safeParse(valid).success).toBe(true);
  });

  it("trims caption and alt", () => {
    const parsed = approveMediaSchema.parse({
      ...valid,
      caption: "  pool  ",
      alt: "  alt  ",
    });
    expect(parsed.caption).toBe("pool");
    expect(parsed.alt).toBe("alt");
  });

  it("rejects blank, over-long caption and over-long alt", () => {
    expect(
      approveMediaSchema.safeParse({ ...valid, caption: "   " }).success,
    ).toBe(false);
    expect(
      approveMediaSchema.safeParse({ ...valid, caption: "x".repeat(501) })
        .success,
    ).toBe(false);
    expect(
      approveMediaSchema.safeParse({ ...valid, alt: "x".repeat(251) }).success,
    ).toBe(false);
    expect(approveMediaSchema.safeParse({ ...valid, alt: "" }).success).toBe(
      false,
    );
  });

  it("rejects malformed ids", () => {
    expect(
      approveMediaSchema.safeParse({ ...valid, mediaId: "nope" }).success,
    ).toBe(false);
  });
});

describe("rejectMediaSchema and setCoverSchema", () => {
  const ids = {
    propertyId: "a0000000-0000-0000-0000-000000000010",
    sectionId: "a0000000-0000-0000-0000-000000000011",
    mediaId: "a0000000-0000-0000-0000-0000000000aa",
  };

  it("accepts uuid ids and rejects malformed ones", () => {
    expect(
      rejectMediaSchema.safeParse({
        propertyId: ids.propertyId,
        mediaId: ids.mediaId,
      }).success,
    ).toBe(true);
    expect(setCoverSchema.safeParse(ids).success).toBe(true);
    expect(setCoverSchema.safeParse({ ...ids, mediaId: "bad" }).success).toBe(
      false,
    );
  });
});
