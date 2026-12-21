"use server";

import { refresh, revalidatePath } from "next/cache";
import type { z } from "zod";

import { requireAdmin } from "@/lib/auth";
import { getOwnProperty } from "@/modules/properties/repo";

import { getOwnKnowledgeItem } from "./repo";
import { knowledgeItemInputSchema } from "./schema";
import {
  applyTemplate,
  createKnowledgeItem as serviceCreateKnowledgeItem,
  deleteKnowledgeItem as serviceDeleteKnowledgeItem,
  editKnowledgeItem,
  InvalidSectionError,
  KnowledgeItemNotFoundError,
  KnowledgeLimitError,
  SectionLimitError,
  TemplateNotEmptyError,
} from "./service";
import { isTemplatePackId } from "./types";

export type KnowledgeFormState = {
  status: "idle" | "error" | "success";
  fieldErrors?: Record<string, string[]>;
  formError?: string;
  redirectTo?: string;
};

const idle: KnowledgeFormState = { status: "idle" };

function collectData(formData: FormData): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const key of formData.keys()) {
    if (!key.startsWith("data.")) continue;
    const field = key.slice(5);
    if (field === "steps") {
      data.steps = String(formData.get(key) ?? "")
        .split("\n")
        .map((step) => step.trim())
        .filter((step) => step.length > 0);
    } else {
      data[field] = String(formData.get(key) ?? "");
    }
  }
  return data;
}

function collectSchedule(formData: FormData): unknown {
  const freq = formData.get("schedule.freq");
  if (typeof freq !== "string" || freq === "") return null;
  const times = formData
    .getAll("schedule.time")
    .map((value) => String(value).trim())
    .filter((value) => value.length > 0);
  const schedule: Record<string, unknown> = { freq, times };
  if (freq === "weekly") {
    schedule.by_day = formData
      .getAll("schedule.by_day")
      .map((value) => String(value));
  }
  return schedule;
}

function parseInput(formData: FormData, typeOverride?: string) {
  return knowledgeItemInputSchema.safeParse({
    type: typeOverride ?? formData.get("type") ?? "",
    title: formData.get("title") ?? "",
    body_md: formData.get("body_md") ?? "",
    visibility: formData.get("visibility") ?? "",
    section_id: formData.get("section_id") ?? "",
    checkin_essential: formData.get("checkin_essential") != null,
    data: collectData(formData),
    schedule: collectSchedule(formData),
  });
}

// Paths in `data`/`schedule` become `data.<field>`/`schedule.<field>` ids so
// inline errors sit next to their inputs; anything else uses the top key.
function fieldErrors(
  error: z.ZodError,
): NonNullable<KnowledgeFormState["fieldErrors"]> {
  const result: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const path = issue.path.filter(
      (part): part is string | number => typeof part !== "symbol",
    );
    const field = path.length === 0 ? "form" : path.map(String).join(".");
    (result[field] ??= []).push(issue.message);
  }
  return result;
}

export async function createKnowledgeItem(
  _prev: KnowledgeFormState,
  formData: FormData,
): Promise<KnowledgeFormState> {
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
    await serviceCreateKnowledgeItem(propertyId, {
      type: parsed.data.type,
      section_id: parsed.data.section_id,
      title: parsed.data.title,
      body_md: parsed.data.body_md,
      data: parsed.data.data,
      schedule: parsed.data.schedule,
      visibility: parsed.data.visibility,
      checkin_essential: parsed.data.checkin_essential,
    });
  } catch (error) {
    if (error instanceof KnowledgeLimitError) {
      return { status: "error", formError: "errorItemLimit" };
    }
    if (error instanceof InvalidSectionError) {
      return {
        status: "error",
        fieldErrors: { section_id: ["errorSectionInvalid"] },
      };
    }
    return { status: "error", formError: "errorCreateFailed" };
  }
  refresh();
  revalidatePath(`/admin/properties/${propertyId}/knowledge`);
  return {
    status: "success",
    redirectTo: `/admin/properties/${propertyId}/knowledge`,
  };
}

export async function updateKnowledgeItem(
  _prev: KnowledgeFormState,
  formData: FormData,
): Promise<KnowledgeFormState> {
  await requireAdmin();

  const propertyId = formData.get("property_id");
  const itemId = formData.get("item_id");
  if (typeof propertyId !== "string" || typeof itemId !== "string") {
    return idle;
  }

  const property = await getOwnProperty(propertyId);
  if (!property) {
    return { status: "error", formError: "errorNotFound" };
  }
  const item = await getOwnKnowledgeItem(propertyId, itemId);
  if (!item) {
    return { status: "error", formError: "errorNotFound" };
  }

  // The type is fixed after creation; it comes from the stored item.
  const parsed = parseInput(formData, item.type);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrors(parsed.error) };
  }

  try {
    await editKnowledgeItem(propertyId, itemId, {
      section_id: parsed.data.section_id,
      title: parsed.data.title,
      body_md: parsed.data.body_md,
      data: parsed.data.data,
      schedule: parsed.data.schedule,
      visibility: parsed.data.visibility,
      checkin_essential: parsed.data.checkin_essential,
    });
  } catch (error) {
    if (error instanceof KnowledgeItemNotFoundError) {
      return { status: "error", formError: "errorNotFound" };
    }
    if (error instanceof InvalidSectionError) {
      return {
        status: "error",
        fieldErrors: { section_id: ["errorSectionInvalid"] },
      };
    }
    return { status: "error", formError: "errorUpdateFailed" };
  }
  revalidatePath(`/admin/properties/${propertyId}/knowledge`);
  revalidatePath(`/admin/properties/${propertyId}/knowledge/${itemId}`);
  return { status: "success" };
}

export type DeleteKnowledgeState = {
  status: "idle" | "error";
  formError?: string;
  redirectTo?: string;
};

export async function deleteKnowledgeItem(
  _prev: DeleteKnowledgeState,
  formData: FormData,
): Promise<DeleteKnowledgeState> {
  await requireAdmin();

  const propertyId = formData.get("property_id");
  const itemId = formData.get("item_id");
  if (typeof propertyId !== "string" || typeof itemId !== "string") {
    return { status: "idle" };
  }

  const item = await getOwnKnowledgeItem(propertyId, itemId);
  if (!item) {
    return { status: "error", formError: "errorNotFound" };
  }

  try {
    await serviceDeleteKnowledgeItem(itemId, propertyId);
  } catch (error) {
    if (error instanceof KnowledgeItemNotFoundError) {
      return { status: "error", formError: "errorNotFound" };
    }
    return { status: "error", formError: "errorDeleteFailed" };
  }
  refresh();
  revalidatePath(`/admin/properties/${propertyId}/knowledge`);
  return {
    status: "idle",
    redirectTo: `/admin/properties/${propertyId}/knowledge`,
  };
}

export type ApplyTemplateState = {
  status: "idle" | "error" | "success";
  formError?: string;
};

export async function applyKnowledgeTemplate(
  _prev: ApplyTemplateState,
  formData: FormData,
): Promise<ApplyTemplateState> {
  await requireAdmin();

  const propertyId = formData.get("property_id");
  const pack = formData.get("template");
  if (typeof propertyId !== "string" || typeof pack !== "string") {
    return { status: "idle" };
  }

  const property = await getOwnProperty(propertyId);
  if (!property) {
    return { status: "error", formError: "errorNotFound" };
  }
  if (!isTemplatePackId(pack)) {
    return { status: "error", formError: "errorTemplateInvalid" };
  }

  try {
    await applyTemplate(propertyId, pack);
  } catch (error) {
    if (error instanceof TemplateNotEmptyError) {
      return { status: "error", formError: "errorTemplateNotEmpty" };
    }
    if (error instanceof SectionLimitError) {
      return { status: "error", formError: "errorSectionLimit" };
    }
    if (error instanceof KnowledgeItemNotFoundError) {
      return { status: "error", formError: "errorNotFound" };
    }
    return { status: "error", formError: "errorTemplateFailed" };
  }
  refresh();
  revalidatePath(`/admin/properties/${propertyId}/knowledge`);
  return { status: "success" };
}
