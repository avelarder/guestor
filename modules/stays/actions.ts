"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireAdmin } from "@/lib/auth";
import { getOwnProperty } from "@/modules/properties/repo";

import { getOwnStay } from "./repo";
import { stayInputSchema } from "./schema";
import {
  createStay as serviceCreateStay,
  regenerateCode as serviceRegenerateCode,
  revokeStay as serviceRevokeStay,
  StayCodeCollisionError,
  StayInvalidError,
  StayNotFoundError,
} from "./service";

export type StayFormState = {
  status: "idle" | "error" | "success";
  fieldErrors?: Record<string, string[]>;
  formError?: string;
  code?: string;
  stayId?: string;
};

const idle: StayFormState = { status: "idle" };

function parseInput(formData: FormData) {
  return stayInputSchema.safeParse({
    check_in: formData.get("check_in") ?? "",
    check_out: formData.get("check_out") ?? "",
    guest_name: formData.get("guest_name") ?? "",
    guest_phone: formData.get("guest_phone") ?? "",
  });
}

function fieldErrors(
  error: z.ZodError,
): NonNullable<StayFormState["fieldErrors"]> {
  const { fieldErrors } = z.flattenError(error);
  return fieldErrors as NonNullable<StayFormState["fieldErrors"]>;
}

function mapServiceError(error: unknown, fallback: string): StayFormState {
  if (error instanceof StayNotFoundError) {
    return { status: "error", formError: "errorNotFound" };
  }
  if (error instanceof StayInvalidError) {
    return { status: "error", formError: "errorStayInvalid" };
  }
  if (error instanceof StayCodeCollisionError) {
    return { status: "error", formError: "errorCodeCollision" };
  }
  return { status: "error", formError: fallback };
}

export async function createStay(
  _prev: StayFormState,
  formData: FormData,
): Promise<StayFormState> {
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
    const { stayId, code } = await serviceCreateStay(propertyId, parsed.data);
    revalidatePath(`/admin/properties/${propertyId}/stays`);
    // The code only ever leaves in this result; never in a URL or redirect.
    return { status: "success", code, stayId };
  } catch (error) {
    return mapServiceError(error, "errorCreateFailed");
  }
}

export async function regenerateStayCode(
  _prev: StayFormState,
  formData: FormData,
): Promise<StayFormState> {
  await requireAdmin();

  const propertyId = formData.get("property_id");
  const stayId = formData.get("stay_id");
  if (typeof propertyId !== "string" || typeof stayId !== "string") {
    return idle;
  }

  const property = await getOwnProperty(propertyId);
  if (!property) {
    return { status: "error", formError: "errorNotFound" };
  }
  const stay = await getOwnStay(propertyId, stayId);
  if (!stay) {
    return { status: "error", formError: "errorNotFound" };
  }

  try {
    const { code } = await serviceRegenerateCode(propertyId, stayId);
    revalidatePath(`/admin/properties/${propertyId}/stays`);
    return { status: "success", code, stayId };
  } catch (error) {
    return mapServiceError(error, "errorRegenerateFailed");
  }
}

export async function revokeStay(
  _prev: StayFormState,
  formData: FormData,
): Promise<StayFormState> {
  await requireAdmin();

  const propertyId = formData.get("property_id");
  const stayId = formData.get("stay_id");
  if (typeof propertyId !== "string" || typeof stayId !== "string") {
    return idle;
  }

  const property = await getOwnProperty(propertyId);
  if (!property) {
    return { status: "error", formError: "errorNotFound" };
  }
  const stay = await getOwnStay(propertyId, stayId);
  if (!stay) {
    return { status: "error", formError: "errorNotFound" };
  }

  try {
    await serviceRevokeStay(stayId);
    revalidatePath(`/admin/properties/${propertyId}/stays`);
    return { status: "success", stayId };
  } catch (error) {
    return mapServiceError(error, "errorRevokeFailed");
  }
}
