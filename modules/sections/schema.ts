import { z } from "zod";

import { isSectionIconKey, type SectionIconKey } from "./icons";

export const SECTION_KINDS = ["inside", "outside"] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

export const MAX_SECTIONS_PER_PROPERTY = 50;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const sectionInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "errorNameRequired")
    .max(60, "errorNameTooLong"),
  kind: z.enum(SECTION_KINDS, "errorKindInvalid"),
  icon: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .pipe(
      z.union([
        z.null(),
        z.string().refine(isSectionIconKey, "errorIconInvalid"),
      ]),
    )
    .transform((value) => value as SectionIconKey | null),
});

export type SectionInput = z.infer<typeof sectionInputSchema>;

export const reorderInputSchema = z.object({
  property_id: z.string().regex(UUID_PATTERN, "errorNotFound"),
  section_ids: z
    .array(z.string().regex(UUID_PATTERN, "errorIdInvalid"))
    .max(MAX_SECTIONS_PER_PROPERTY, "errorSectionLimit"),
});

export type ReorderInput = z.infer<typeof reorderInputSchema>;

export type Section = {
  id: string;
  propertyId: string;
  name: string;
  icon: SectionIconKey | null;
  kind: SectionKind;
  position: number;
};
