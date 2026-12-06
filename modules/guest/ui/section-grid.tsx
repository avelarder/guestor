import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createElement } from "react";

import { resolveSectionIcon } from "@/modules/sections/icons";
import type { Section } from "@/modules/sections/schema";

// Inside sections first, then outside; each group keeps the repo order
// (admin position). Every card links to its section page.
export async function SectionGrid({
  slug,
  sections,
}: {
  slug: string;
  sections: Section[];
}) {
  const t = await getTranslations("guestLanding");
  const groups: { kind: Section["kind"]; label: string }[] = [
    { kind: "inside", label: t("sectionsInside") },
    { kind: "outside", label: t("sectionsOutside") },
  ];
  return (
    <div className="flex flex-col gap-6">
      {groups.map(({ kind, label }) => {
        const items = sections.filter((s) => s.kind === kind);
        if (items.length === 0) return null;
        return (
          <section key={kind} aria-label={label}>
            <h2 className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
              {label}
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {items.map((section) => (
                <Link
                  key={section.id}
                  href={`/${slug}/sections/${section.id}`}
                  className="bg-card ring-border hover:bg-accent focus-visible:outline-ring flex min-h-20 items-center gap-3 rounded-2xl p-4 ring-1 transition-colors focus-visible:outline-2"
                >
                  {createElement(
                    resolveSectionIcon(section.icon, section.kind),
                    {
                      className: "text-primary size-5 shrink-0",
                      "aria-hidden": true,
                    },
                  )}
                  <span className="text-sm leading-tight font-semibold">
                    {section.name}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
