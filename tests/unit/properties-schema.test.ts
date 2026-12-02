import { describe, expect, it } from "vitest";

import {
  generateSlug,
  propertyInputSchema,
  RESERVED_SLUGS,
  slugSchema,
  wifiPasswordSchema,
} from "@/modules/properties/schema";

const validInput = {
  name: "Casa Sol",
  slug: "casa-sol-1a2b",
  address: "",
  city: "",
  lat: "",
  lng: "",
  timezone: "Europe/Madrid",
  default_locale: "en",
  checkin_time: "",
  checkout_time: "",
  wifi_ssid: "",
};

describe("propertyInputSchema", () => {
  it("accepts a minimal valid input and normalizes empties to null", () => {
    const parsed = propertyInputSchema.safeParse(validInput);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.address).toBeNull();
      expect(parsed.data.lat).toBeNull();
      expect(parsed.data.lng).toBeNull();
      expect(parsed.data.checkin_time).toBeNull();
      expect(parsed.data.wifi_ssid).toBeNull();
    }
  });

  it("requires a non-empty name of at most 100 chars", () => {
    expect(
      propertyInputSchema.safeParse({ ...validInput, name: " " }).success,
    ).toBe(false);
    expect(
      propertyInputSchema.safeParse({ ...validInput, name: "x".repeat(101) })
        .success,
    ).toBe(false);
  });

  it("requires a valid IANA timezone (UTC allowed)", () => {
    expect(
      propertyInputSchema.safeParse({ ...validInput, timezone: "UTC" }).success,
    ).toBe(true);
    expect(
      propertyInputSchema.safeParse({ ...validInput, timezone: "Mars/Olympus" })
        .success,
    ).toBe(false);
    expect(
      propertyInputSchema.safeParse({ ...validInput, timezone: "" }).success,
    ).toBe(false);
  });

  it("rejects an invalid default_locale", () => {
    expect(
      propertyInputSchema.safeParse({ ...validInput, default_locale: "xx" })
        .success,
    ).toBe(false);
  });

  it("requires lat and lng together within range", () => {
    expect(
      propertyInputSchema.safeParse({ ...validInput, lat: "40.4" }).success,
    ).toBe(false);
    expect(
      propertyInputSchema.safeParse({ ...validInput, lng: "-3.7" }).success,
    ).toBe(false);
    expect(
      propertyInputSchema.safeParse({
        ...validInput,
        lat: "40.4",
        lng: "-3.7",
      }).success,
    ).toBe(true);
    expect(
      propertyInputSchema.safeParse({ ...validInput, lat: "91", lng: "0" })
        .success,
    ).toBe(false);
    expect(
      propertyInputSchema.safeParse({ ...validInput, lat: "0", lng: "181" })
        .success,
    ).toBe(false);
  });

  it("validates optional HH:MM times", () => {
    expect(
      propertyInputSchema.safeParse({ ...validInput, checkin_time: "15:30" })
        .success,
    ).toBe(true);
    expect(
      propertyInputSchema.safeParse({ ...validInput, checkin_time: "25:00" })
        .success,
    ).toBe(false);
    expect(
      propertyInputSchema.safeParse({ ...validInput, checkout_time: "noon" })
        .success,
    ).toBe(false);
  });

  it("limits wifi_ssid to 32 chars and maps blank to null", () => {
    const parsed = propertyInputSchema.safeParse({
      ...validInput,
      wifi_ssid: "  HomeNet  ",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.wifi_ssid).toBe("HomeNet");
    expect(
      propertyInputSchema.safeParse({
        ...validInput,
        wifi_ssid: "x".repeat(33),
      }).success,
    ).toBe(false);
  });
});

describe("slugSchema", () => {
  it("accepts kebab-case slugs", () => {
    expect(slugSchema.safeParse("casa-sol-1a2b").success).toBe(true);
    expect(slugSchema.safeParse("abc").success).toBe(true);
  });

  it("rejects bad format and lengths", () => {
    for (const slug of [
      "ab",
      "x".repeat(61),
      "Casa-Sol",
      "casa_sol",
      "-casa",
      "casa-",
      "casa--sol",
      "casa sol",
    ]) {
      expect(slugSchema.safeParse(slug).success, slug).toBe(false);
    }
  });

  it("rejects reserved slugs", () => {
    for (const slug of RESERVED_SLUGS) {
      expect(slugSchema.safeParse(slug).success, slug).toBe(false);
    }
  });
});

describe("generateSlug", () => {
  it("kebabs the name, folds accents and appends a 4-char suffix", () => {
    const slug = generateSlug("Casa Sól ñandú", () => "abcd");
    expect(slug).toBe("casa-sol-nandu-abcd");
  });

  it("cuts the base to 40 chars without a trailing dash", () => {
    const slug = generateSlug("a".repeat(60), () => "wxyz");
    expect(slug).toBe(`${"a".repeat(40)}-wxyz`);
    const boundary = generateSlug(`${"b".repeat(39)} tail`, () => "wxyz");
    expect(boundary.startsWith("b".repeat(39))).toBe(true);
    expect(boundary).not.toMatch(/-wxyz?-/);
    expect(boundary.endsWith("-wxyz")).toBe(true);
  });

  it("falls back to 'property' for names without ASCII", () => {
    expect(generateSlug("🌟🌟🌟", () => "zz99")).toBe("property-zz99");
    expect(generateSlug("", () => "zz99")).toBe("property-zz99");
  });

  it("produces slugs that satisfy slugSchema", () => {
    const slug = generateSlug("Mi Villa Bonita");
    expect(slugSchema.safeParse(slug).success).toBe(true);
    expect(slug).toMatch(/^mi-villa-bonita-[a-z0-9]{4}$/);
  });
});

describe("wifiPasswordSchema", () => {
  it("requires 8-63 characters", () => {
    expect(wifiPasswordSchema.safeParse("short").success).toBe(false);
    expect(wifiPasswordSchema.safeParse("x".repeat(8)).success).toBe(true);
    expect(wifiPasswordSchema.safeParse("x".repeat(63)).success).toBe(true);
    expect(wifiPasswordSchema.safeParse("x".repeat(64)).success).toBe(false);
  });
});
