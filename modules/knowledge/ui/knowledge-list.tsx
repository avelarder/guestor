import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Section } from "@/modules/sections/schema";

import { formatSchedule } from "../schema";
import type { KnowledgeItem } from "../types";
import { TemplatePicker } from "./template-picker";
import { typeLabelKey } from "./type-labels";

export async function KnowledgeList({
  propertyId,
  sections,
  items,
}: {
  propertyId: string;
  sections: Section[];
  items: KnowledgeItem[];
}) {
  const t = await getTranslations("knowledge");
  const locale = await getLocale();

  if (items.length === 0) {
    return (
      <div className="border-border mt-6 rounded-lg border border-dashed p-6 text-center">
        <p className="font-medium">{t("emptyTitle")}</p>
        <p className="text-muted-foreground mt-1 text-sm">
          {t("emptyDescription")}
        </p>
        <Link
          href={`/admin/properties/${propertyId}/knowledge/new`}
          className={cn(buttonVariants(), "mt-4 min-h-11 w-full text-base")}
        >
          {t("addItem")}
        </Link>
        <TemplatePicker propertyId={propertyId} />
      </div>
    );
  }

  const groups: { key: string; name: string; items: KnowledgeItem[] }[] = [];
  for (const section of sections) {
    const grouped = items.filter((item) => item.sectionId === section.id);
    if (grouped.length > 0) {
      groups.push({ key: section.id, name: section.name, items: grouped });
    }
  }
  const general = items.filter((item) => item.sectionId === null);
  if (general.length > 0) {
    groups.push({ key: "general", name: t("generalSection"), items: general });
  }

  return (
    <div className="mt-6 space-y-6">
      <Link
        href={`/admin/properties/${propertyId}/knowledge/new`}
        className={cn(buttonVariants(), "min-h-11 w-full text-base")}
      >
        {t("addItem")}
      </Link>
      {groups.map((group) => (
        <section key={group.key}>
          <h2 className="text-sm font-medium">{group.name}</h2>
          <ul className="mt-2 space-y-2" aria-label={group.name}>
            {group.items.map((item) => (
              <li key={item.id} className="border-border rounded-lg border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{item.title}</p>
                    <p className="text-muted-foreground text-sm">
                      {t(typeLabelKey(item.type))}
                      {item.schedule
                        ? ` · ${formatSchedule(item.schedule, locale, t("scheduleEveryDay"))}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="bg-accent text-muted-foreground rounded-full px-2 py-0.5 text-xs">
                      {t(`visibility.${item.visibility}`)}
                    </span>
                    <Link
                      href={`/admin/properties/${propertyId}/knowledge/${item.id}`}
                      className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
                    >
                      {t("edit")}
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <TemplatePicker propertyId={propertyId} />
    </div>
  );
}
