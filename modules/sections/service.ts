import {
  insertSection,
  listOwnSections,
  softDeleteSection,
  updateSection,
} from "./repo";
import {
  MAX_SECTIONS_PER_PROPERTY,
  type SectionInput,
  type SectionKind,
} from "./schema";

export class SectionNotFoundError extends Error {
  constructor() {
    super("section not found");
    this.name = "SectionNotFoundError";
  }
}

export class SectionLimitError extends Error {
  constructor() {
    super("section limit reached");
    this.name = "SectionLimitError";
  }
}

export class SectionNotEmptyError extends Error {
  constructor() {
    super("section still has content");
    this.name = "SectionNotEmptyError";
  }
}

function isInsufficientPrivilege(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "42501"
  );
}

function isForeignKeyViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23503"
  );
}

function nextPosition(
  sections: { kind: SectionKind; position: number }[],
  kind: SectionKind,
): number {
  let max = -1;
  for (const section of sections) {
    if (section.kind === kind && section.position > max) {
      max = section.position;
    }
  }
  return max + 1;
}

export async function createSection(
  propertyId: string,
  input: SectionInput,
): Promise<{ id: string }> {
  const sections = await listOwnSections(propertyId);
  if (sections.length >= MAX_SECTIONS_PER_PROPERTY) {
    throw new SectionLimitError();
  }
  return insertSection(propertyId, {
    ...input,
    position: nextPosition(sections, input.kind),
  });
}

export async function editSection(
  propertyId: string,
  sectionId: string,
  currentKind: SectionKind,
  input: SectionInput,
): Promise<void> {
  const position =
    input.kind === currentKind
      ? undefined
      : nextPosition(await listOwnSections(propertyId), input.kind);
  const updated = await updateSection(sectionId, { ...input, position });
  if (!updated) throw new SectionNotFoundError();
}

export async function deleteSection(sectionId: string): Promise<void> {
  try {
    await softDeleteSection(sectionId);
  } catch (error) {
    if (isForeignKeyViolation(error)) throw new SectionNotEmptyError();
    if (isInsufficientPrivilege(error)) throw new SectionNotFoundError();
    throw error;
  }
}
