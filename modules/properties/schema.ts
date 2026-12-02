import { z } from "zod";

import { localeSchema } from "@/modules/i18n/schema";

export const RESERVED_SLUGS = new Set([
  "admin",
  "api",
  "_next",
  "auth",
  "static",
  "debug",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
  "manifest.webmanifest",
  "sw.js",
]);

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const slugSchema = z
  .string()
  .trim()
  .min(3, "errorSlugTooShort")
  .max(60, "errorSlugTooLong")
  .regex(SLUG_PATTERN, "errorSlugInvalid")
  .refine((slug) => !RESERVED_SLUGS.has(slug), "errorSlugReserved");

function randomSlugSuffix(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export function generateSlug(
  name: string,
  random: () => string = randomSlugSuffix,
): string {
  const base = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  const stem = base.length > 0 ? base : "property";
  return `${stem}-${random()}`;
}

const optionalText = (max: number, error: string) =>
  z
    .string()
    .trim()
    .max(max, error)
    .transform((value) => (value === "" ? null : value));

const optionalCoordinate = (min: number, max: number, error: string) =>
  z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : Number(value)))
    .pipe(z.union([z.null(), z.number(error).min(min, error).max(max, error)]));

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const optionalTime = (error: string) =>
  z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .pipe(z.union([z.null(), z.string().regex(TIME_PATTERN, error)]));

function isValidTimeZone(value: string): boolean {
  if (value === "UTC") return true;
  try {
    return Intl.supportedValuesOf("timeZone").includes(value);
  } catch {
    return false;
  }
}

export const propertyInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "errorNameRequired")
      .max(100, "errorNameTooLong"),
    slug: z
      .string()
      .trim()
      .transform((value) => (value === "" ? null : value))
      .pipe(z.union([z.null(), slugSchema])),
    address: optionalText(200, "errorAddressTooLong"),
    city: optionalText(100, "errorCityTooLong"),
    lat: optionalCoordinate(-90, 90, "errorLatRange"),
    lng: optionalCoordinate(-180, 180, "errorLngRange"),
    timezone: z
      .string()
      .trim()
      .min(1, "errorTimezoneRequired")
      .refine(isValidTimeZone, "errorTimezoneInvalid"),
    default_locale: localeSchema,
    checkin_time: optionalTime("errorTimeInvalid"),
    checkout_time: optionalTime("errorTimeInvalid"),
    wifi_ssid: z
      .string()
      .trim()
      .refine(
        (value) => value === "" || value.length <= 32,
        "errorWifiSsidTooLong",
      )
      .transform((value) => (value === "" ? null : value)),
  })
  .check((ctx) => {
    const { lat, lng } = ctx.value;
    if ((lat === null) !== (lng === null)) {
      ctx.issues.push({
        code: "custom",
        message: "errorLatLngPair",
        input: lat === null ? lat : lng,
        path: [lat === null ? "lat" : "lng"],
      });
    }
  });

export type PropertyInput = z.infer<typeof propertyInputSchema>;

export const wifiPasswordSchema = z
  .string()
  .min(8, "errorWifiPasswordInvalid")
  .max(63, "errorWifiPasswordInvalid");

export type Property = {
  id: string;
  slug: string;
  name: string;
  address: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  timezone: string;
  defaultLocale: string;
  wifiSsid: string | null;
  checkinTime: string | null;
  checkoutTime: string | null;
  hasWifiPassword: boolean;
};

export type PropertySummary = Pick<
  Property,
  "id" | "slug" | "name" | "city" | "hasWifiPassword"
>;
