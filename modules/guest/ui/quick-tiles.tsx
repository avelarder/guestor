import { Clock, Trash2, TriangleAlert, Wifi } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

export type QuickTilesProps = {
  slug: string;
  wifiSsid: string | null;
  scheduleNext: string | null;
  hasEmergency: boolean;
  checkoutLabel: string;
};

const tileClass =
  "bg-card ring-border flex min-h-20 flex-col justify-center gap-1 rounded-2xl p-4 text-left ring-1";
const tileIconClass = "text-primary size-5";
const tileTitleClass = "text-sm font-semibold";
const tileDetailClass = "text-muted-foreground text-xs";

// Quick answers at the top of the landing page. Only Checkout is always
// shown; the other tiles appear when the property has matching data.
export async function QuickTiles({
  slug,
  wifiSsid,
  scheduleNext,
  hasEmergency,
  checkoutLabel,
}: QuickTilesProps) {
  const t = await getTranslations("guestLanding");
  return (
    <div className="grid grid-cols-2 gap-3">
      {wifiSsid ? (
        <Link
          href={`/${slug}/wifi`}
          className={`${tileClass} focus-visible:outline-ring hover:bg-accent transition-colors focus-visible:outline-2`}
        >
          <Wifi className={tileIconClass} aria-hidden />
          <span className={tileTitleClass}>{t("tileWifi")}</span>
          <span className={tileDetailClass}>{wifiSsid}</span>
        </Link>
      ) : null}
      {scheduleNext ? (
        <Link
          href={`/${slug}/schedules`}
          className={`${tileClass} focus-visible:outline-ring hover:bg-accent transition-colors focus-visible:outline-2`}
        >
          <Trash2 className={tileIconClass} aria-hidden />
          <span className={tileTitleClass}>{t("tileSchedule")}</span>
          <span className={tileDetailClass}>
            {t("nextUp", { label: scheduleNext })}
          </span>
        </Link>
      ) : null}
      {hasEmergency ? (
        <Link
          href={`/${slug}/emergency`}
          className={`${tileClass} focus-visible:outline-ring hover:bg-accent transition-colors focus-visible:outline-2`}
        >
          <TriangleAlert className={tileIconClass} aria-hidden />
          <span className={tileTitleClass}>{t("tileEmergency")}</span>
        </Link>
      ) : null}
      <div className={tileClass}>
        <Clock className={tileIconClass} aria-hidden />
        <span className={tileTitleClass}>{t("tileCheckout")}</span>
        <span className={tileDetailClass}>{checkoutLabel}</span>
      </div>
    </div>
  );
}
