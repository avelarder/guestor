"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

export function ProfileBanner() {
  const t = useTranslations("adminProfile");
  return (
    <Link
      href="/admin/profile"
      className="border-border bg-muted/50 block w-full max-w-sm rounded-lg border p-4"
    >
      <span className="block font-medium">{t("bannerTitle")}</span>
      <span className="text-muted-foreground mt-1 block text-sm">
        {t("bannerBody")}
      </span>
      <span className="mt-2 inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">
        {t("bannerCta")}
      </span>
    </Link>
  );
}
