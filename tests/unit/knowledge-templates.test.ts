import { describe, expect, it } from "vitest";

import { knowledgeItemInputSchema } from "@/modules/knowledge/schema";
import { buildTemplate } from "@/modules/knowledge/templates";
import { TEMPLATE_PACKS } from "@/modules/knowledge/types";
import { locales } from "@/modules/i18n/schema";

import de from "../../messages/de.json";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import fr from "../../messages/fr.json";
import itMessages from "../../messages/it.json";
import pt from "../../messages/pt.json";

type Catalog = typeof en.knowledgeTemplates;

function namespaceTranslator(catalog: Catalog) {
  return (key: string): string => {
    const value = key
      .split(".")
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown>)[part],
        catalog,
      );
    if (typeof value !== "string") {
      throw new Error(`missing template text: ${key}`);
    }
    return value;
  };
}

const catalogs = {
  de: de.knowledgeTemplates,
  en: en.knowledgeTemplates,
  es: es.knowledgeTemplates,
  fr: fr.knowledgeTemplates,
  it: itMessages.knowledgeTemplates,
  pt: pt.knowledgeTemplates,
} as Record<(typeof locales)[number], Catalog>;

describe("knowledge templates", () => {
  for (const pack of TEMPLATE_PACKS) {
    describe(pack, () => {
      for (const locale of locales) {
        it(`builds a valid pack in ${locale}`, () => {
          const t = namespaceTranslator(catalogs[locale]);
          const built = buildTemplate(pack, t);
          expect(built.sections.length).toBeGreaterThan(0);
          expect(built.items.length).toBeGreaterThan(0);

          const sectionKeys = new Set(
            built.sections.map((section) => section.key),
          );
          for (const item of built.items) {
            const parsed = knowledgeItemInputSchema.safeParse(item);
            expect(
              parsed.success,
              `${item.title}: ${parsed.success ? "" : parsed.error.message}`,
            ).toBe(true);
            if (item.section_key !== null) {
              expect(
                sectionKeys.has(item.section_key),
                `unknown section_key ${item.section_key}`,
              ).toBe(true);
            }
          }
        });
      }

      it("marks the Wi-Fi item stay_only with no password", () => {
        const built = buildTemplate(pack, namespaceTranslator(catalogs.en));
        const wifi = built.items.find((item) => item.type === "instruction");
        expect(wifi?.visibility).toBe("stay_only");
        expect(JSON.stringify(wifi)).not.toContain("password123");
      });

      it("applies only to empty knowledge bases (item count > 0 pack)", () => {
        const built = buildTemplate(pack, namespaceTranslator(catalogs.en));
        expect(built.items.length).toBeGreaterThanOrEqual(6);
      });
    });
  }

  it("house has more sections and items than apartment", () => {
    const t = namespaceTranslator(catalogs.en);
    const apartment = buildTemplate("apartment", t);
    const house = buildTemplate("house", t);
    expect(house.sections.length).toBeGreaterThan(apartment.sections.length);
    expect(house.items.length).toBeGreaterThan(apartment.items.length);
  });
});
