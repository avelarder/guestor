"use server";

import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";

import { requireAdmin } from "@/lib/auth";
import { getOwnProperty } from "@/modules/properties/repo";

import { getOwnSection, reorderSections as repoReorderSections } from "./repo";
import { reorderInputSchema, sectionInputSchema } from "./schema";
import {
  createSection as serviceCreateSection,
  deleteSection as serviceDeleteSection,
  editSection,
  SectionLimitError,
  SectionNotEmptyError,
  SectionNotFoundError,
} from "./service";

export type SectionFormState = {
  status: "idle" | "error" | "success";
  fieldErrors?: Record<string, string[]>;
  formError?: string;
  redirectTo?: string;
};

const idle: SectionFormState = { status: "idle" };

function parseInput(formData: FormData) {
  return sectionInputSchema.safeParse({
    name: formData.get("name") ?? "",
    kind: formData.get("kind") ?? "",
    icon: formData.get("icon") ?? "",
  });
}

function fieldErrors(
  error: z.ZodError,
): NonNullable<SectionFormState["fieldErrors"]> {
  const { fieldErrors } = z.flattenError(error);
  return fieldErrors as NonNullable<SectionFormState["fieldErrors"]>;
}

function isInsufficientPrivilege(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "42501"
  );
}

function isInvalidParameter(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "22023"
  );
}

export async function createSection(
  _prev: SectionFormState,
  formData: FormData,
): Promise<SectionFormState> {
  await requireAdmin();

  const propertyId = formData.get("property_id");
  if (typeof propertyId !== "string") return idle;

  const property = await getOwnProperty(propertyId);
  if (!property) {
    return { status: "error", formError: "errorNotFound" };
  }

  const parsed = parseInput(formData);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrors(parsed.error) };
  }

  try {
    await serviceCreateSection(propertyId, parsed.data);
  } catch (error) {
    if (error instanceof SectionLimitError) {
      return { status: "error", formError: "errorSectionLimit" };
    }
    return { status: "error", formError: "errorCreateFailed" };
  }
  refresh();
  revalidatePath(`/admin/properties/${propertyId}/sections`);
  return {
    status: "success",
    redirectTo: `/admin/properties/${propertyId}/sections`,
  };
}

export async function updateSection(
  _prev: SectionFormState,
  formData: FormData,
): Promise<SectionFormState> {
  await requireAdmin();

  const propertyId = formData.get("property_id");
  const sectionId = formData.get("section_id");
  if (typeof propertyId !== "string" || typeof sectionId !== "string") {
    return idle;
  }

  const property = await getOwnProperty(propertyId);
  if (!property) {
    return { status: "error", formError: "errorNotFound" };
  }
  const section = await getOwnSection(propertyId, sectionId);
  if (!section) {
    return { status: "error", formError: "errorNotFound" };
  }

  const parsed = parseInput(formData);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrors(parsed.error) };
  }

  try {
    await editSection(propertyId, sectionId, section.kind, parsed.data);
  } catch (error) {
    if (error instanceof SectionNotFoundError) {
      return { status: "error", formError: "errorNotFound" };
    }
    return { status: "error", formError: "errorUpdateFailed" };
  }
  revalidatePath(`/admin/properties/${propertyId}/sections`);
  revalidatePath(`/admin/properties/${propertyId}/sections/${sectionId}`);
  return { status: "success" };
}

export type DeleteSectionState = {
  status: "idle" | "error";
  formError?: string;
  redirectTo?: string;
};

export async function deleteSection(
  _prev: DeleteSectionState,
  formData: FormData,
): Promise<DeleteSectionState> {
  await requireAdmin();

  const propertyId = formData.get("property_id");
  const sectionId = formData.get("section_id");
  if (typeof propertyId !== "string" || typeof sectionId !== "string") {
    return { status: "idle" };
  }

  const section = await getOwnSection(propertyId, sectionId);
  if (!section) {
    return { status: "error", formError: "errorNotFound" };
  }

  try {
    await serviceDeleteSection(sectionId);
  } catch (error) {
    if (error instanceof SectionNotEmptyError) {
      return { status: "error", formError: "errorSectionNotEmpty" };
    }
    if (error instanceof SectionNotFoundError) {
      return { status: "error", formError: "errorNotFound" };
    }
    return { status: "error", formError: "errorDeleteFailed" };
  }
  refresh();
  revalidatePath(`/admin/properties/${propertyId}/sections`);
  return {
    status: "idle",
    redirectTo: `/admin/properties/${propertyId}/sections`,
  };
}

export type ReorderState = {
  status: "idle" | "error" | "success";
  formError?: string;
};

export async function reorderSections(
  propertyId: string,
  sectionIds: string[],
): Promise<ReorderState> {
  await requireAdmin();

  const parsed = reorderInputSchema.safeParse({
    property_id: propertyId,
    section_ids: sectionIds,
  });
  if (!parsed.success) {
    return { status: "error", formError: "errorReorderInvalid" };
  }

  const property = await getOwnProperty(propertyId);
  if (!property) {
    return { status: "error", formError: "errorNotFound" };
  }

  try {
    await repoReorderSections(propertyId, parsed.data.section_ids);
  } catch (error) {
    if (isInsufficientPrivilege(error)) {
      return { status: "error", formError: "errorNotFound" };
    }
    if (isInvalidParameter(error)) {
      return { status: "error", formError: "errorReorderInvalid" };
    }
    return { status: "error", formError: "errorReorderFailed" };
  }
  revalidatePath(`/admin/properties/${propertyId}/sections`);
  return { status: "success" };
}
