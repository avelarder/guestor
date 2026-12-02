import { defaultLocale, localeSchema, locales, type Locale } from "./schema";

const RESERVED_SEGMENTS = new Set(["admin", "api", "debug", "_next"]);

export function slugFromPathname(pathname: string): string | null {
  const segment = pathname.split("/")[1];
  if (!segment) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    return null;
  }
  if (RESERVED_SEGMENTS.has(decoded) || decoded.includes(".")) return null;
  return decoded;
}

export function matchAcceptLanguage(
  header: string | null | undefined,
): Locale | null {
  if (!header) return null;

  const candidates: { tag: string; q: number; index: number }[] = [];
  header.split(",").forEach((entry, index) => {
    const parts = entry.trim().split(";");
    const tag = parts[0]?.trim();
    if (!tag || tag === "*") return;

    let q = 1;
    for (const param of parts.slice(1)) {
      const [key, value] = param.trim().split("=");
      if (key?.trim().toLowerCase() !== "q") continue;
      q = Number(value);
      if (Number.isNaN(q) || q < 0 || q > 1) return;
    }
    if (q <= 0) return;
    candidates.push({ tag, q, index });
  });

  candidates.sort((a, b) => b.q - a.q || a.index - b.index);

  for (const { tag } of candidates) {
    const primary = tag.split("-")[0]?.toLowerCase();
    const match = locales.find((locale) => locale === primary);
    if (match) return match;
  }
  return null;
}

export async function resolveLocale({
  cookie,
  acceptLanguage,
  getPropertyDefault,
}: {
  cookie?: string | null;
  acceptLanguage?: string | null;
  getPropertyDefault?: () => Promise<Locale | null>;
}): Promise<Locale> {
  const parsed = localeSchema.safeParse(cookie);
  if (parsed.success) return parsed.data;

  const fromHeader = matchAcceptLanguage(acceptLanguage);
  if (fromHeader) return fromHeader;

  const propertyDefault = await getPropertyDefault?.();
  if (propertyDefault) return propertyDefault;

  return defaultLocale;
}
