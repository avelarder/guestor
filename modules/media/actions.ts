"use server";

import { refresh, revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth";
import { getOwnProperty } from "@/modules/properties/repo";
import { getOwnSection } from "@/modules/sections/repo";

import {
  finalizeImageSchema,
  finalizeVideoSchema,
  isImageMimeType,
  isVideoMimeType,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  uploadRequestSchema,
} from "./schema";
import {
  createImageUploadTarget,
  createVideoUploadTarget,
  finalizeImageUpload as serviceFinalizeImage,
  finalizeVideoUpload as serviceFinalizeVideo,
  InvalidImageError,
  MediaNotFoundError,
  VideoUnavailableError,
} from "./service";

export type MediaActionState = {
  status: "success" | "error";
  formError?: string;
};

export type CreateImageUploadState = MediaActionState & {
  uploadId?: string;
  path?: string;
  token?: string;
};

export type CreateVideoUploadState = MediaActionState & {
  uploadId?: string;
  url?: string;
};

async function getOwnedSection(propertyId: string, sectionId: string) {
  const property = await getOwnProperty(propertyId);
  if (!property) return null;
  const section = await getOwnSection(propertyId, sectionId);
  if (!section) return null;
  return { property, section };
}

function validateUploadRequest(
  input: unknown,
  kind: "image" | "video",
): { status: "error"; formError: string } | null {
  const parsed = uploadRequestSchema.safeParse(input);
  if (!parsed.success) return { status: "error", formError: "errorType" };
  const { mimeType, size } = parsed.data;
  if (kind === "image") {
    if (!isImageMimeType(mimeType)) {
      return { status: "error", formError: "errorType" };
    }
    if (size > MAX_IMAGE_BYTES) {
      return { status: "error", formError: "errorSizeImage" };
    }
  } else {
    if (!isVideoMimeType(mimeType)) {
      return { status: "error", formError: "errorType" };
    }
    if (size > MAX_VIDEO_BYTES) {
      return { status: "error", formError: "errorSizeVideo" };
    }
  }
  return null;
}

export async function createImageUpload(
  input: unknown,
): Promise<CreateImageUploadState> {
  await requireAdmin();

  const parsed = uploadRequestSchema.safeParse(input);
  if (!parsed.success) return { status: "error", formError: "errorNotFound" };

  const owned = await getOwnedSection(
    parsed.data.propertyId,
    parsed.data.sectionId,
  );
  if (!owned) return { status: "error", formError: "errorNotFound" };

  const invalid = validateUploadRequest(input, "image");
  if (invalid) return invalid;

  try {
    const target = await createImageUploadTarget(parsed.data.propertyId);
    return { status: "success", ...target };
  } catch {
    return { status: "error", formError: "errorUploadFailed" };
  }
}

export async function finalizeImageUpload(
  input: unknown,
): Promise<MediaActionState> {
  await requireAdmin();

  const parsed = finalizeImageSchema.safeParse(input);
  if (!parsed.success) return { status: "error", formError: "errorNotFound" };
  const { propertyId, sectionId, uploadId } = parsed.data;

  const owned = await getOwnedSection(propertyId, sectionId);
  if (!owned) return { status: "error", formError: "errorNotFound" };

  try {
    await serviceFinalizeImage(propertyId, sectionId, uploadId);
  } catch (error) {
    if (error instanceof InvalidImageError) {
      return { status: "error", formError: "errorInvalidImage" };
    }
    if (error instanceof MediaNotFoundError) {
      return { status: "error", formError: "errorNotFound" };
    }
    return { status: "error", formError: "errorUploadFailed" };
  }
  refresh();
  revalidatePath(`/admin/properties/${propertyId}/sections/${sectionId}`);
  return { status: "success" };
}

export async function createVideoUpload(
  input: unknown,
): Promise<CreateVideoUploadState> {
  await requireAdmin();

  const parsed = uploadRequestSchema.safeParse(input);
  if (!parsed.success) return { status: "error", formError: "errorNotFound" };

  const owned = await getOwnedSection(
    parsed.data.propertyId,
    parsed.data.sectionId,
  );
  if (!owned) return { status: "error", formError: "errorNotFound" };

  const invalid = validateUploadRequest(input, "video");
  if (invalid) return invalid;

  try {
    const target = await createVideoUploadTarget(
      parsed.data.propertyId,
      parsed.data.sectionId,
    );
    return { status: "success", ...target };
  } catch (error) {
    if (error instanceof VideoUnavailableError) {
      return { status: "error", formError: "errorVideoUnavailable" };
    }
    return { status: "error", formError: "errorUploadFailed" };
  }
}

export async function finalizeVideoUpload(
  input: unknown,
): Promise<MediaActionState> {
  await requireAdmin();

  const parsed = finalizeVideoSchema.safeParse(input);
  if (!parsed.success) return { status: "error", formError: "errorNotFound" };
  const { propertyId, sectionId, uploadId } = parsed.data;

  const owned = await getOwnedSection(propertyId, sectionId);
  if (!owned) return { status: "error", formError: "errorNotFound" };

  try {
    await serviceFinalizeVideo(propertyId, sectionId, uploadId);
  } catch (error) {
    if (error instanceof MediaNotFoundError) {
      return { status: "error", formError: "errorNotFound" };
    }
    if (error instanceof VideoUnavailableError) {
      return { status: "error", formError: "errorVideoUnavailable" };
    }
    return { status: "error", formError: "errorUploadFailed" };
  }
  refresh();
  revalidatePath(`/admin/properties/${propertyId}/sections/${sectionId}`);
  return { status: "success" };
}
