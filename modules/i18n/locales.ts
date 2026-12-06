// zod-free locale constants: client components (LanguageSwitcher) import
// from here so the ~30 KB gzip zod bundle stays out of the guest JS budget
// (#13). Server code can keep importing schema.ts, which re-exports these.
export const locales = ["en", "es", "fr", "de", "pt", "it"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";
export const LOCALE_COOKIE = "NEXT_LOCALE";

export const localeNames: Record<Locale, string> = {
  en: "English",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  pt: "Português",
  it: "Italiano",
};
