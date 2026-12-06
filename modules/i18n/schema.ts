import { z } from "zod";

import { locales } from "./locales";

export { LOCALE_COOKIE, defaultLocale, localeNames, locales } from "./locales";
export type { Locale } from "./locales";

export const localeSchema = z.enum(locales);
