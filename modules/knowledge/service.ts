import { getTranslations } from "next-intl/server";

import { getOwnProperty } from "@/modules/properties/repo";
import { getOwnSection } from "@/modules/sections/repo";

import {
  applyKnowledgeTemplateRpc,
  countOwnKnowledgeItems,
  insertKnowledgeItem,
  softDeleteKnowledgeItem,
  updateKnowledgeItem,
  type KnowledgeItemWrite,
} from "./repo";
import { knowledgeItemInputSchema } from "./schema";
import { buildTemplate } from "./templates";
import {
  MAX_KNOWLEDGE_ITEMS_PER_PROPERTY,
  type KnowledgeType,
  type TemplatePackId,
} from "./types";

export class KnowledgeItemNotFoundError extends Error {
  constructor() {
    super("knowledge item not found");
    this.name = "KnowledgeItemNotFoundError";
  }
}

export class KnowledgeLimitError extends Error {
  constructor() {
    super("knowledge item limit reached");
    this.name = "KnowledgeLimitError";
  }
}

export class InvalidSectionError extends Error {
  constructor() {
    super("section is not part of this property");
    this.name = "InvalidSectionError";
  }
}

export class TemplateNotEmptyError extends Error {
  constructor() {
    super("template can only be applied to an empty knowledge base");
    this.name = "TemplateNotEmptyError";
  }
}

export class SectionLimitError extends Error {
  constructor() {
    super("section limit reached");
    this.name = "SectionLimitError";
  }
}

function errorCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
  ) {
    return (error as { code: string }).code;
  }
  return undefined;
}

async function assertValidSection(
  propertyId: string,
  sectionId: string | null,
): Promise<void> {
  if (sectionId === null) return;
  const section = await getOwnSection(propertyId, sectionId);
  if (!section) throw new InvalidSectionError();
}

export async function createKnowledgeItem(
  propertyId: string,
  input: KnowledgeItemWrite & { type: KnowledgeType },
): Promise<{ id: string }> {
  if (
    (await countOwnKnowledgeItems(propertyId)) >=
    MAX_KNOWLEDGE_ITEMS_PER_PROPERTY
  ) {
    throw new KnowledgeLimitError();
  }
  await assertValidSection(propertyId, input.section_id);
  return insertKnowledgeItem(propertyId, input);
}

export async function editKnowledgeItem(
  propertyId: string,
  itemId: string,
  input: KnowledgeItemWrite,
): Promise<void> {
  await assertValidSection(propertyId, input.section_id);
  const updated = await updateKnowledgeItem(itemId, input);
  if (!updated) throw new KnowledgeItemNotFoundError();
}

export async function deleteKnowledgeItem(itemId: string): Promise<void> {
  try {
    await softDeleteKnowledgeItem(itemId);
  } catch (error) {
    if (errorCode(error) === "42501") throw new KnowledgeItemNotFoundError();
    throw error;
  }
}

export async function applyTemplate(
  propertyId: string,
  packId: TemplatePackId,
): Promise<void> {
  const property = await getOwnProperty(propertyId);
  if (!property) throw new KnowledgeItemNotFoundError();

  const t = await getTranslations({
    locale: property.defaultLocale,
    namespace: "knowledgeTemplates",
  });
  const pack = buildTemplate(packId, t);

  // Validate every item against the same schemas the form uses so invalid
  // pack content can never reach the RPC.
  for (const item of pack.items) {
    const parsed = knowledgeItemInputSchema.safeParse(item);
    if (!parsed.success) {
      throw new Error(
        `invalid template item "${item.title}": ${parsed.error.message}`,
      );
    }
  }

  try {
    await applyKnowledgeTemplateRpc(propertyId, pack.sections, pack.items);
  } catch (error) {
    const code = errorCode(error);
    if (code === "23505") throw new TemplateNotEmptyError();
    if (code === "54000") throw new SectionLimitError();
    if (code === "42501") throw new KnowledgeItemNotFoundError();
    throw error;
  }
}
