import type { SectionIconKey } from "@/modules/sections/icons";
import type { SectionKind } from "@/modules/sections/schema";

import type { KnowledgeType, TemplatePackId } from "./types";

export type TemplateSection = {
  key: string;
  name: string;
  kind: SectionKind;
  icon: SectionIconKey;
};

export type TemplateItem = {
  section_key: string | null;
  type: KnowledgeType;
  title: string;
  body_md: string;
  data: Record<string, unknown>;
  schedule: Record<string, unknown> | null;
  visibility: "public" | "stay_only";
  checkin_essential?: boolean;
};

export type TemplatePack = {
  sections: TemplateSection[];
  items: TemplateItem[];
};

type Translate = (key: string) => string;

function steps(t: Translate, key: string): string[] {
  return t(`${key}.steps`)
    .split("\n")
    .map((step) => step.trim())
    .filter((step) => step.length > 0)
    .slice(0, 20);
}

function section(
  t: Translate,
  key: string,
  kind: SectionKind,
  icon: SectionIconKey,
): TemplateSection {
  return { key, name: t(`sections.${key}`), kind, icon };
}

function baseItems(t: Translate, heating: TemplateItem): TemplateItem[] {
  return [
    {
      section_key: null,
      type: "instruction",
      title: t("items.wifi.title"),
      body_md: t("items.wifi.body"),
      data: { steps: steps(t, "items.wifi") },
      schedule: null,
      visibility: "stay_only",
    },
    {
      section_key: null,
      type: "schedule",
      title: t("items.trash.title"),
      body_md: t("items.trash.body"),
      data: {},
      schedule: { freq: "weekly", by_day: ["TU", "FR"], times: ["19:00"] },
      visibility: "public",
    },
    heating,
    {
      section_key: null,
      type: "instruction",
      title: t("items.checkout.title"),
      body_md: t("items.checkout.body"),
      data: { steps: steps(t, "items.checkout") },
      schedule: null,
      visibility: "public",
      checkin_essential: true,
    },
    {
      section_key: null,
      type: "rule",
      title: t("items.rules.title"),
      body_md: t("items.rules.body"),
      data: {},
      schedule: null,
      visibility: "public",
    },
    {
      section_key: null,
      type: "emergency",
      title: t("items.emergency.title"),
      body_md: t("items.emergency.body"),
      data: { phone: "112" },
      schedule: null,
      visibility: "public",
    },
  ];
}

function baseSections(t: Translate): TemplateSection[] {
  return [
    section(t, "kitchen", "inside", "cooking-pot"),
    section(t, "bathroom", "inside", "bath"),
    section(t, "livingRoom", "inside", "sofa"),
    section(t, "bedroom", "inside", "bed-double"),
  ];
}

export function buildTemplate(
  pack: TemplatePackId,
  t: Translate,
): TemplatePack {
  if (pack === "house") {
    return {
      sections: [
        ...baseSections(t),
        section(t, "garden", "outside", "trees"),
        section(t, "parking", "outside", "car"),
      ],
      items: [
        ...baseItems(t, {
          section_key: null,
          type: "appliance",
          title: t("items.heatingHouse.title"),
          body_md: t("items.heatingHouse.body"),
          data: { name: t("items.heatingHouse.name") },
          schedule: null,
          visibility: "public",
          checkin_essential: true,
        }),
        {
          section_key: "garden",
          type: "item_location",
          title: t("items.trashBins.title"),
          body_md: t("items.trashBins.body"),
          data: {
            item: t("items.trashBins.item"),
            location: t("items.trashBins.location"),
          },
          schedule: null,
          visibility: "public",
        },
      ],
    };
  }
  return {
    sections: baseSections(t),
    items: baseItems(t, {
      section_key: "livingRoom",
      type: "appliance",
      title: t("items.heatingApartment.title"),
      body_md: t("items.heatingApartment.body"),
      data: { name: t("items.heatingApartment.name") },
      schedule: null,
      visibility: "public",
      checkin_essential: true,
    }),
  };
}
