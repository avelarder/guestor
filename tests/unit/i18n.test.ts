import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import { setLocale } from "@/modules/i18n/actions";
import { LOCALE_COOKIE } from "@/modules/i18n/schema";
import {
  matchAcceptLanguage,
  resolveLocale,
  slugFromPathname,
} from "@/modules/i18n/service";

const { cookieSet } = vi.hoisted(() => ({ cookieSet: vi.fn() }));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ set: cookieSet, get: vi.fn() })),
}));

describe("matchAcceptLanguage", () => {
  it("matches an exact supported language", () => {
    expect(matchAcceptLanguage("es")).toBe("es");
    expect(matchAcceptLanguage("fr-FR,fr;q=0.9,en;q=0.8")).toBe("fr");
  });

  it("matches the primary subtag of a regional tag", () => {
    expect(matchAcceptLanguage("es-MX")).toBe("es");
    expect(matchAcceptLanguage("pt-BR,en;q=0.5")).toBe("pt");
  });

  it("respects q-weight ordering", () => {
    expect(matchAcceptLanguage("fr;q=0.5,de;q=0.9")).toBe("de");
  });

  it("returns null for unsupported languages", () => {
    expect(matchAcceptLanguage("ja-JP,ja;q=0.9")).toBeNull();
  });

  it("returns null for empty, null, or malformed headers", () => {
    expect(matchAcceptLanguage("")).toBeNull();
    expect(matchAcceptLanguage(null)).toBeNull();
    expect(matchAcceptLanguage(undefined)).toBeNull();
    expect(matchAcceptLanguage(";;;")).toBeNull();
    expect(matchAcceptLanguage("*,en-x;q=abc")).toBeNull();
  });

  it("excludes entries with q=0", () => {
    expect(matchAcceptLanguage("es;q=0,en;q=0.5")).toBe("en");
    expect(matchAcceptLanguage("es;q=0")).toBeNull();
  });
});

describe("resolveLocale", () => {
  it("returns a valid cookie locale without calling the property lookup", async () => {
    const getPropertyDefault = vi.fn(async () => "de" as const);
    await expect(
      resolveLocale({ cookie: "fr", getPropertyDefault }),
    ).resolves.toBe("fr");
    expect(getPropertyDefault).not.toHaveBeenCalled();
  });

  it("ignores an invalid cookie and falls through to Accept-Language", async () => {
    await expect(
      resolveLocale({ cookie: "xx", acceptLanguage: "it-IT" }),
    ).resolves.toBe("it");
  });

  it("does not call the property lookup when the header matches", async () => {
    const getPropertyDefault = vi.fn(async () => "de" as const);
    await expect(
      resolveLocale({
        cookie: "xx",
        acceptLanguage: "es-MX",
        getPropertyDefault,
      }),
    ).resolves.toBe("es");
    expect(getPropertyDefault).not.toHaveBeenCalled();
  });

  it("uses the property default when cookie and header do not match", async () => {
    const getPropertyDefault = vi.fn(async () => "de" as const);
    await expect(
      resolveLocale({
        cookie: null,
        acceptLanguage: "ja-JP",
        getPropertyDefault,
      }),
    ).resolves.toBe("de");
    expect(getPropertyDefault).toHaveBeenCalledOnce();
  });

  it("falls back to en when the lookup returns null", async () => {
    const getPropertyDefault = vi.fn(async () => null);
    await expect(
      resolveLocale({ acceptLanguage: "ja-JP", getPropertyDefault }),
    ).resolves.toBe("en");
    await expect(resolveLocale({})).resolves.toBe("en");
  });
});

describe("slugFromPathname", () => {
  it("extracts the first path segment for guest paths", () => {
    expect(slugFromPathname("/casa-sol-7k2m")).toBe("casa-sol-7k2m");
    expect(slugFromPathname("/casa/x")).toBe("casa");
  });

  it("returns null for the root and reserved routes", () => {
    expect(slugFromPathname("/")).toBeNull();
    expect(slugFromPathname("/admin")).toBeNull();
    expect(slugFromPathname("/api/x")).toBeNull();
    expect(slugFromPathname("/debug/sentry")).toBeNull();
    expect(slugFromPathname("/_next/data")).toBeNull();
  });

  it("returns null for malformed percent-encoding", () => {
    expect(slugFromPathname("/%E0%A4%A")).toBeNull();
  });
});

describe("setLocale", () => {
  it("sets the locale cookie with the expected attributes", async () => {
    cookieSet.mockClear();
    const result = await setLocale("de");
    expect(result).toEqual({ error: null });
    expect(cookieSet).toHaveBeenCalledWith(LOCALE_COOKIE, "de", {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
      httpOnly: true,
      secure: false,
    });
  });

  it("rejects unsupported values without setting the cookie", async () => {
    cookieSet.mockClear();
    const result = await setLocale("xx");
    expect(result.error).toBeTruthy();
    expect(cookieSet).not.toHaveBeenCalled();
  });
});

describe("message files", () => {
  const messagesDir = path.resolve(__dirname, "../../messages");

  function flattenKeys(value: unknown, prefix = ""): string[] {
    if (typeof value === "string") return [prefix];
    return Object.entries(value as Record<string, unknown>).flatMap(
      ([key, child]) => flattenKeys(child, prefix ? `${prefix}.${key}` : key),
    );
  }

  const files = readdirSync(messagesDir).filter((f) => f.endsWith(".json"));
  const catalogs = Object.fromEntries(
    files.map((file) => [
      file,
      JSON.parse(readFileSync(path.join(messagesDir, file), "utf8")),
    ]),
  );
  const enKeys = flattenKeys(catalogs["en.json"]).sort();

  it("includes all six locales", () => {
    expect(files.sort()).toEqual([
      "de.json",
      "en.json",
      "es.json",
      "fr.json",
      "it.json",
      "pt.json",
    ]);
  });

  it.each(files)("%s has the same keys as en.json", (file) => {
    expect(flattenKeys(catalogs[file]).sort()).toEqual(enKeys);
  });

  it.each(files)("%s has only non-empty string values", (file) => {
    const catalog = catalogs[file] as Record<string, unknown>;
    const entries = flattenKeys(catalog).map(
      (key) =>
        [
          key,
          key
            .split(".")
            .reduce<unknown>(
              (v, k) => (v as Record<string, unknown>)[k],
              catalog,
            ),
        ] as const,
    );
    for (const [key, value] of entries) {
      expect(typeof value, key).toBe("string");
      expect((value as string).length, key).toBeGreaterThan(0);
    }
  });
});
