import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Property } from "@/modules/properties/schema";

import { deriveStayStatus, formatStayDate, type StaySummary } from "../schema";
import { RegenerateCodeDialog } from "./regenerate-code-dialog";
import { RevokeStayDialog } from "./revoke-stay-dialog";
import { StatusBadge } from "./status-badge";

export async function StayList({
  property,
  stays,
}: {
  property: Property;
  stays: StaySummary[];
}) {
  const t = await getTranslations("stays");
  const locale = await getLocale();
  const guestUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/${property.slug}`;

  if (stays.length === 0) {
    return (
      <div className="border-border mt-6 rounded-lg border border-dashed p-6 text-center">
        <p className="font-medium">{t("emptyTitle")}</p>
        <p className="text-muted-foreground mt-1 text-sm">
          {t("emptyDescription")}
        </p>
        <Link
          href={`/admin/properties/${property.id}/stays/new`}
          className={cn(buttonVariants(), "mt-4 min-h-11 w-full text-base")}
        >
          {t("addStay")}
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-4">
      <Link
        href={`/admin/properties/${property.id}/stays/new`}
        className={cn(buttonVariants(), "min-h-11 w-full text-base")}
      >
        {t("addStay")}
      </Link>
      <ul className="space-y-3">
        {stays.map((stay) => {
          const status = deriveStayStatus(stay);
          const checkIn = formatStayDate(
            stay.checkIn,
            locale,
            property.timezone,
          );
          const checkOut = formatStayDate(
            stay.checkOut,
            locale,
            property.timezone,
          );
          return (
            <li key={stay.id} className="border-border rounded-lg border p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {stay.guestName ?? t("guestFallback")}
                  </p>
                  <p className="text-muted-foreground text-sm">
                    {t("datesLabel", { checkIn, checkOut })}
                  </p>
                </div>
                <StatusBadge status={status} />
              </div>
              {status === "active" && (
                <div className="mt-3 flex flex-wrap gap-3">
                  <RegenerateCodeDialog
                    propertyId={property.id}
                    stayId={stay.id}
                    guestPhone={stay.guestPhone}
                    propertyName={property.name}
                    guestUrl={guestUrl}
                    checkIn={checkIn}
                    checkOut={checkOut}
                  />
                  <RevokeStayDialog propertyId={property.id} stayId={stay.id} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
