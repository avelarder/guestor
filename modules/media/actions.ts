"use server";

import { refresh, revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth";
import { getOwnProperty } from "@/modules/properties/repo";
import { getOwnSection } from "@/modules/sections/repo";

import {
  finalizeImageSchema,
  finalizeVideoSchema,
  approveMediaSchema,
  isImageMimeType,
  isVideoMimeType,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  rejectMediaSchema,
  setCoverSchema,
  uploadRequestSchema,
} from "./schema";
import {
  approveMedia,
  mediaExistsForProperty,
  rejectMedia,
  setPropertyCover,
} from "./repo";
import {
  createImageUploadTarget,
  createVideoUploadTarget,
  emitMediaApproved,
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

function revalidateMediaPaths(
  property: { id: string; slug: string },
  sectionId: string | null,
): void {
  refresh();
  revalidatePath(`/admin/properties/${property.id}/media/review`);
  if (sectionId) {
    revalidatePath(`/admin/properties/${property.id}/sections/${sectionId}`);
  }
  revalidatePath(`/${property.slug}`);
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function approveMediaAction(
  input: unknown,
): Promise<MediaActionState> {
  await requireAdmin();

  const parsed = approveMediaSchema.safeParse(input);
  if (!parsed.success) {
    const idsValid =
      UUID_PATTERN.test((input as { propertyId?: string })?.propertyId ?? "") &&
      UUID_PATTERN.test((input as { mediaId?: string })?.mediaId ?? "");
    return {
      status: "error",
      formError: idsValid ? "errorInvalid" : "errorNotFound",
    };
  }
  const { propertyId, mediaId, caption, alt } = parsed.data;

  const property = await getOwnProperty(propertyId);
  if (!property) return { status: "error", formError: "errorNotFound" };

  const updated = await approveMedia(propertyId, mediaId, caption, alt);
  if (!updated) {
    const exists = await mediaExistsForProperty(propertyId, mediaId);
    return {
      status: "error",
      formError: exists ? "errorAlreadyReviewed" : "errorNotFound",
    };
  }

  await emitMediaApproved({
    mediaId: updated.id,
    propertyId,
    sectionId: updated.sectionId,
    kind: updated.kind,
  });
  revalidateMediaPaths(property, updated.sectionId);
  return { status: "success" };
}

export async function rejectMediaAction(
  input: unknown,
): Promise<MediaActionState> {
  await requireAdmin();

  const parsed = rejectMediaSchema.safeParse(input);
  if (!parsed.success) return { status: "error", formError: "errorNotFound" };
  const { propertyId, mediaId } = parsed.data;

  const property = await getOwnProperty(propertyId);
  if (!property) return { status: "error", formError: "errorNotFound" };

  const updated = await rejectMedia(propertyId, mediaId);
  if (!updated) {
    const exists = await mediaExistsForProperty(propertyId, mediaId);
    return {
      status: "error",
      formError: exists ? "errorAlreadyReviewed" : "errorNotFound",
    };
  }

  revalidateMediaPaths(property, updated.sectionId);
  return { status: "success" };
}

export async function setCoverMediaAction(
  input: unknown,
): Promise<MediaActionState> {
  await requireAdmin();

  const parsed = setCoverSchema.safeParse(input);
  if (!parsed.success) return { status: "error", formError: "errorNotFound" };
  const { propertyId, sectionId, mediaId } = parsed.data;

  const property = await getOwnProperty(propertyId);
  if (!property) return { status: "error", formError: "errorNotFound" };

  const updated = await setPropertyCover(propertyId, mediaId);
  if (!updated) return { status: "error", formError: "errorNotCoverable" };

  revalidateMediaPaths(property, sectionId);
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
