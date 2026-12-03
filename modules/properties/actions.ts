"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireAdmin } from "@/lib/auth";
import { applyTemplate } from "@/modules/knowledge/service";
import { isTemplatePackId } from "@/modules/knowledge/types";

import {
  getOwnProperty,
  setWifiPassword as repoSetWifiPassword,
  softDeleteProperty,
} from "./repo";
import {
  propertyInputSchema,
  wifiPasswordSchema,
  type PropertyInput,
} from "./schema";
import {
  createProperty as serviceCreateProperty,
  editProperty,
  PropertyNotFoundError,
  SlugTakenError,
} from "./service";

export type PropertyFormState = {
  status: "idle" | "error" | "success";
  fieldErrors?: Record<string, string[]>;
  formError?: string;
};

const idle: PropertyFormState = { status: "idle" };

function parseInput(formData: FormData) {
  return propertyInputSchema.safeParse({
    name: formData.get("name") ?? "",
    slug: formData.get("slug") ?? "",
    address: formData.get("address") ?? "",
    city: formData.get("city") ?? "",
    lat: formData.get("lat") ?? "",
    lng: formData.get("lng") ?? "",
    timezone: formData.get("timezone") ?? "",
    default_locale: formData.get("default_locale") ?? "",
    checkin_time: formData.get("checkin_time") ?? "",
    checkout_time: formData.get("checkout_time") ?? "",
    wifi_ssid: formData.get("wifi_ssid") ?? "",
  });
}

function fieldErrors(
  error: z.ZodError,
): NonNullable<PropertyFormState["fieldErrors"]> {
  const { fieldErrors } = z.flattenError(error);
  return fieldErrors as NonNullable<PropertyFormState["fieldErrors"]>;
}

export async function createProperty(
  _prev: PropertyFormState,
  formData: FormData,
): Promise<PropertyFormState> {
  const { userId } = await requireAdmin();

  const parsed = parseInput(formData);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrors(parsed.error) };
  }

  let created: { id: string };
  try {
    created = await serviceCreateProperty(userId, parsed.data);
  } catch (error) {
    if (error instanceof SlugTakenError) {
      return {
        status: "error",
        fieldErrors: { slug: ["errorSlugTaken"] },
      };
    }
    return { status: "error", formError: "errorCreateFailed" };
  }
  const templateValue = formData.get("template");
  const template =
    typeof templateValue === "string" && isTemplatePackId(templateValue)
      ? templateValue
      : null;
  revalidatePath("/admin");
  if (template !== null) {
    try {
      await applyTemplate(created.id, template);
    } catch {
      revalidatePath(`/admin/properties/${created.id}/knowledge`);
      redirect(`/admin/properties/${created.id}/knowledge`);
    }
  }
  redirect(`/admin/properties/${created.id}`);
}

export async function updateProperty(
  _prev: PropertyFormState,
  formData: FormData,
): Promise<PropertyFormState> {
  await requireAdmin();

  const propertyId = formData.get("property_id");
  if (typeof propertyId !== "string") return idle;

  const existing = await getOwnProperty(propertyId);
  if (!existing) {
    return { status: "error", formError: "errorNotFound" };
  }

  const parsed = parseInput(formData);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrors(parsed.error) };
  }
  if (parsed.data.slug === null) {
    return {
      status: "error",
      fieldErrors: { slug: ["errorSlugTooShort"] },
    };
  }
  if (parsed.data.wifi_ssid === null && existing.hasWifiPassword) {
    return {
      status: "error",
      fieldErrors: { wifi_ssid: ["errorWifiSsidNeededForPassword"] },
    };
  }

  try {
    await editProperty(
      propertyId,
      parsed.data as PropertyInput & { slug: string },
    );
  } catch (error) {
    if (error instanceof SlugTakenError) {
      return {
        status: "error",
        fieldErrors: { slug: ["errorSlugTaken"] },
      };
    }
    if (error instanceof PropertyNotFoundError) {
      return { status: "error", formError: "errorNotFound" };
    }
    return { status: "error", formError: "errorUpdateFailed" };
  }
  revalidatePath("/admin");
  revalidatePath(`/admin/properties/${propertyId}`);
  return { status: "success" };
}

export type WifiFormState = {
  status: "idle" | "error" | "success";
  fieldErrors?: { password?: string[] };
  formError?: string;
};

function isInsufficientPrivilege(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "42501"
  );
}

function isInvalidParameter(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "22023"
  );
}

export async function setWifiPassword(
  _prev: WifiFormState,
  formData: FormData,
): Promise<WifiFormState> {
  await requireAdmin();

  const propertyId = formData.get("property_id");
  if (typeof propertyId !== "string") return { status: "idle" };

  const property = await getOwnProperty(propertyId);
  if (!property) {
    return { status: "error", formError: "errorNotFound" };
  }

  const parsed = wifiPasswordSchema.safeParse(formData.get("password") ?? "");
  if (!parsed.success) {
    return {
      status: "error",
      fieldErrors: { password: ["errorWifiPasswordInvalid"] },
    };
  }
  if (!property.wifiSsid) {
    return {
      status: "error",
      fieldErrors: { password: ["errorWifiNeedsSsid"] },
    };
  }

  try {
    await repoSetWifiPassword(propertyId, parsed.data);
  } catch (error) {
    if (isInsufficientPrivilege(error)) {
      return { status: "error", formError: "errorNotFound" };
    }
    if (isInvalidParameter(error)) {
      return {
        status: "error",
        fieldErrors: { password: ["errorWifiPasswordInvalid"] },
      };
    }
    return { status: "error", formError: "errorWifiFailed" };
  }
  revalidatePath("/admin");
  revalidatePath(`/admin/properties/${propertyId}`);
  return { status: "success" };
}

export async function clearWifiPassword(
  _prev: WifiFormState,
  formData: FormData,
): Promise<WifiFormState> {
  await requireAdmin();

  const propertyId = formData.get("property_id");
  if (typeof propertyId !== "string") return { status: "idle" };

  try {
    await repoSetWifiPassword(propertyId, null);
  } catch (error) {
    if (isInsufficientPrivilege(error)) {
      return { status: "error", formError: "errorNotFound" };
    }
    return { status: "error", formError: "errorWifiFailed" };
  }
  revalidatePath("/admin");
  revalidatePath(`/admin/properties/${propertyId}`);
  return { status: "success" };
}

export type DeleteFormState = {
  status: "idle" | "error";
  fieldErrors?: { confirmName?: string[] };
  formError?: string;
};

export async function deleteProperty(
  _prev: DeleteFormState,
  formData: FormData,
): Promise<DeleteFormState> {
  await requireAdmin();

  const propertyId = formData.get("property_id");
  if (typeof propertyId !== "string") return { status: "idle" };

  const property = await getOwnProperty(propertyId);
  if (!property) {
    return { status: "error", formError: "errorNotFound" };
  }

  const confirmName = formData.get("confirm_name");
  if (confirmName !== property.name) {
    return {
      status: "error",
      fieldErrors: { confirmName: ["errorConfirmMismatch"] },
    };
  }

  try {
    await softDeleteProperty(propertyId);
  } catch (error) {
    if (isInsufficientPrivilege(error)) {
      return { status: "error", formError: "errorNotFound" };
    }
    return { status: "error", formError: "errorDeleteFailed" };
  }
  revalidatePath("/admin");
  redirect("/admin");
}
