"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { setLocale } from "../actions";
import { localeNames, locales, type Locale } from "../locales";

// Label and current locale arrive as props so this stays free of next-intl
// client code — that keeps formatjs out of the guest JS budget (#13).
export function LanguageSwitcher({
  locale,
  label,
}: {
  locale: Locale;
  label: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <select
      aria-label={label}
      value={locale}
      disabled={isPending}
      onChange={(event) => {
        const next = event.target.value;
        startTransition(async () => {
          await setLocale(next);
          router.refresh();
        });
      }}
      className="border-input bg-background text-foreground focus-visible:ring-ring min-h-11 rounded-md border px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50 dark:focus-visible:ring-offset-gray-950"
    >
      {locales.map((localeOption) => (
        <option key={localeOption} value={localeOption}>
          {localeNames[localeOption]}
        </option>
      ))}
    </select>
  );
}
