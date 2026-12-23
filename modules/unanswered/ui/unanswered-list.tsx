import { getLocale, getTranslations } from "next-intl/server";

import { listOpenUnanswered } from "../repo";

export async function UnansweredList({
  propertyId,
  timeZone,
}: {
  propertyId: string;
  timeZone: string;
}) {
  const t = await getTranslations("unanswered");
  const locale = await getLocale();
  const items = await listOpenUnanswered(propertyId);
  const dateFmt = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone,
  });

  if (items.length === 0) {
    return <p className="text-muted-foreground text-sm">{t("empty")}</p>;
  }

  return (
    <ul aria-label={t("title")} className="flex flex-col gap-3">
      {items.map((item) => (
        <li
          key={item.id}
          className="bg-card ring-border rounded-2xl p-4 ring-1"
        >
          <p className="text-sm font-medium">{item.question}</p>
          <p className="text-muted-foreground mt-2 text-xs">
            {t("locale", { locale: item.locale })} ·{" "}
            {dateFmt.format(new Date(item.createdAt))}
          </p>
          {item.stay ? (
            <p className="text-muted-foreground mt-1 text-xs">
              {item.stay.guestName ? `${item.stay.guestName} · ` : ""}
              {t("stay", {
                checkIn: dateFmt.format(new Date(item.stay.checkIn)),
                checkOut: dateFmt.format(new Date(item.stay.checkOut)),
              })}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
