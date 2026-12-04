"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";

import type { PropertySummary } from "../schema";

function GuestUrl({ slug }: { slug: string }) {
  const t = useTranslations("properties");
  const [copied, setCopied] = useState(false);
  const url = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/${slug}`;

  return (
    <div className="mt-2 flex items-center gap-2">
      <span className="text-muted-foreground min-w-0 flex-1 truncate text-sm">
        {url}
      </span>
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            // Clipboard unavailable (non-secure context); nothing to do.
          }
        }}
      >
        {copied ? t("copied") : t("copyUrl")}
      </Button>
    </div>
  );
}

export function PropertyList({
  properties,
}: {
  properties: PropertySummary[];
}) {
  const t = useTranslations("properties");

  if (properties.length === 0) {
    return (
      <div className="border-border mt-6 w-full max-w-sm rounded-lg border border-dashed p-6 text-center">
        <p className="font-medium">{t("emptyTitle")}</p>
        <Link
          href="/admin/properties/new"
          className="mt-2 inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
        >
          {t("createFirst")}
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-6 w-full max-w-sm space-y-4">
      <Link href="/admin/properties/new">
        <Button type="button" className="min-h-11 w-full text-base">
          {t("newProperty")}
        </Button>
      </Link>
      <ul className="space-y-3">
        {properties.map((property) => (
          <li key={property.id} className="border-border rounded-lg border p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{property.name}</p>
                {property.city && (
                  <p className="text-muted-foreground text-sm">
                    {property.city}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <Link
                  href={`/admin/properties/${property.id}/sections`}
                  className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
                >
                  {t("sections")}
                </Link>
                <Link
                  href={`/admin/properties/${property.id}/knowledge`}
                  className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
                >
                  {t("knowledge")}
                </Link>
                <Link
                  href={`/admin/properties/${property.id}/stays`}
                  className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
                >
                  {t("stays")}
                </Link>
                <Link
                  href={`/admin/properties/${property.id}`}
                  className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
                >
                  {t("edit")}
                </Link>
              </div>
            </div>
            <GuestUrl slug={property.slug} />
          </li>
        ))}
      </ul>
    </div>
  );
}
