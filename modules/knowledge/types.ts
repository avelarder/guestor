export const KNOWLEDGE_TYPES = [
  "instruction",
  "schedule",
  "item_location",
  "appliance",
  "contact",
  "rule",
  "emergency",
  "faq",
] as const;
export type KnowledgeType = (typeof KNOWLEDGE_TYPES)[number];

export const MAX_KNOWLEDGE_ITEMS_PER_PROPERTY = 200;

export const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export type KnowledgeSchedule = {
  freq: "daily" | "weekly";
  by_day?: Weekday[];
  times: string[];
};

export type KnowledgeVisibility = "public" | "stay_only";

export type KnowledgeItem = {
  id: string;
  propertyId: string;
  sectionId: string | null;
  type: KnowledgeType;
  title: string;
  bodyMd: string;
  data: Record<string, unknown>;
  schedule: KnowledgeSchedule | null;
  visibility: KnowledgeVisibility;
  checkinEssential: boolean;
  createdAt: string;
  updatedAt: string;
};

export const TEMPLATE_PACKS = ["apartment", "house"] as const;
export type TemplatePackId = (typeof TEMPLATE_PACKS)[number];

export function isTemplatePackId(value: string): value is TemplatePackId {
  return (TEMPLATE_PACKS as readonly string[]).includes(value);
}
