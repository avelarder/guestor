"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { buildWhatsAppUrl } from "../schema";

// Shows the code once, with copy and WhatsApp share actions. The caller owns
// what happens afterwards (a "Done" link or dialog close).
export function StayCodePanel({
  code,
  guestPhone,
  propertyName,
  guestUrl,
  checkIn,
  checkOut,
}: {
  code: string;
  guestPhone: string | null;
  propertyName: string;
  guestUrl: string;
  checkIn: string;
  checkOut: string;
}) {
  const t = useTranslations("stays");
  const [copied, setCopied] = useState(false);

  const message = t("whatsappMessage", {
    property: propertyName,
    url: guestUrl,
    code,
    checkIn,
    checkOut,
  });
  const whatsappUrl = buildWhatsAppUrl({ phone: guestPhone, message });

  return (
    <div className="border-border space-y-3 rounded-lg border p-4">
      <p className="text-sm font-medium">{t("codeTitle")}</p>
      <p className="text-muted-foreground text-sm">{t("codeDescription")}</p>
      <p
        aria-live="polite"
        aria-label={t("codeLabel")}
        className="text-center font-mono text-4xl tracking-[0.3em]"
      >
        {code}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              // Clipboard unavailable (non-secure context); nothing to do.
            }
          }}
        >
          {copied ? t("copied") : t("copyCode")}
        </Button>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}
        >
          {t("shareWhatsApp")}
        </a>
      </div>
    </div>
  );
}
