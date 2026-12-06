import { getLocale, getTranslations } from "next-intl/server";

import { formatRecurrence, nextOccurrence } from "@/modules/knowledge/service";
import type { KnowledgeItem } from "@/modules/knowledge/types";

function field(data: KnowledgeItem["data"], key: string): string | undefined {
  const value = data[key];
  return typeof value === "string" && value !== "" ? value : undefined;
}

function Body({ text }: { text: string }) {
  if (!text) return null;
  return (
    <p className="text-muted-foreground text-sm whitespace-pre-line">{text}</p>
  );
}

const linkClass =
  "text-primary focus-visible:outline-ring inline-flex min-h-11 items-center rounded-md text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2";

// One card per knowledge item, rendered per type (issue #13). body_md is
// shown as plain text with line breaks kept — no Markdown rendering yet.
export async function KnowledgeCard({
  item,
  timeZone,
}: {
  item: KnowledgeItem;
  timeZone: string;
}) {
  const t = await getTranslations("guestLanding");
  const locale = await getLocale();
  const dateTimeFmt = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  });

  return (
    <section className="bg-card ring-border flex flex-col gap-3 rounded-2xl p-4 ring-1">
      <h3 className="text-base font-semibold">{item.title}</h3>
      {item.type === "instruction" && Array.isArray(item.data.steps) ? (
        <ol className="text-muted-foreground list-decimal space-y-1 pl-5 text-sm">
          {(item.data.steps as string[]).map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      ) : null}
      {item.type === "schedule" && item.schedule ? (
        <div className="text-muted-foreground text-sm">
          <p>
            {item.schedule.freq === "daily"
              ? t("everyDayAt", {
                  times: formatRecurrence(item.schedule, locale),
                })
              : formatRecurrence(item.schedule, locale)}
          </p>
          {(() => {
            const next = nextOccurrence(item.schedule, new Date(), timeZone);
            return next ? (
              <p className="text-foreground mt-1 font-medium">
                {t("nextUp", { label: dateTimeFmt.format(next) })}
              </p>
            ) : null;
          })()}
        </div>
      ) : null}
      {item.type === "item_location" ? (
        <p className="text-muted-foreground text-sm">
          {field(item.data, "item")} → {field(item.data, "location")}
        </p>
      ) : null}
      {item.type === "appliance" ? (
        <div className="text-muted-foreground text-sm">
          <p>
            {[
              field(item.data, "name"),
              field(item.data, "brand"),
              field(item.data, "model"),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {field(item.data, "manual_url") ? (
            <a
              href={field(item.data, "manual_url")}
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              {t("manualLink")}
            </a>
          ) : null}
        </div>
      ) : null}
      {item.type === "contact" ? (
        <div className="text-muted-foreground text-sm">
          <p className="text-foreground font-medium">
            {field(item.data, "name")}
            {field(item.data, "role") ? ` · ${field(item.data, "role")}` : ""}
          </p>
          <div className="flex flex-wrap gap-x-4">
            {field(item.data, "phone") ? (
              <a
                href={`tel:${field(item.data, "phone")}`}
                className={linkClass}
              >
                {field(item.data, "phone")}
              </a>
            ) : null}
            {field(item.data, "email") ? (
              <a
                href={`mailto:${field(item.data, "email")}`}
                className={linkClass}
              >
                {field(item.data, "email")}
              </a>
            ) : null}
            {field(item.data, "url") ? (
              <a
                href={field(item.data, "url")}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
              >
                {field(item.data, "url")!.replace(/^https:\/\//i, "")}
              </a>
            ) : null}
          </div>
        </div>
      ) : null}
      {item.type === "emergency" ? (
        <div className="text-muted-foreground text-sm">
          {field(item.data, "phone") ? (
            <a href={`tel:${field(item.data, "phone")}`} className={linkClass}>
              {field(item.data, "phone")}
            </a>
          ) : null}
          {field(item.data, "address") ? (
            <p className="whitespace-pre-line">{field(item.data, "address")}</p>
          ) : null}
        </div>
      ) : null}
      <Body text={item.bodyMd} />
    </section>
  );
}
