import { describe, expect, it } from "vitest";

import {
  DEFAULT_ICON,
  resolveSectionIcon,
  SECTION_ICONS,
} from "@/modules/sections/icons";
import {
  MAX_SECTIONS_PER_PROPERTY,
  reorderInputSchema,
  sectionInputSchema,
} from "@/modules/sections/schema";

describe("sectionInputSchema", () => {
  it("accepts a minimal inside section", () => {
    const parsed = sectionInputSchema.parse({
      name: "Kitchen",
      kind: "inside",
      icon: "",
    });
    expect(parsed).toEqual({ name: "Kitchen", kind: "inside", icon: null });
  });

  it("trims the name", () => {
    const parsed = sectionInputSchema.parse({
      name: "  Pool  ",
      kind: "outside",
      icon: "waves",
    });
    expect(parsed.name).toBe("Pool");
    expect(parsed.icon).toBe("waves");
  });

  it("rejects empty and whitespace-only names", () => {
    for (const name of ["", "   "]) {
      const result = sectionInputSchema.safeParse({
        name,
        kind: "inside",
        icon: "",
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        const { fieldErrors } = result.error.flatten();
        expect(fieldErrors.name?.[0]).toBe("errorNameRequired");
      }
    }
  });

  it("rejects names over 60 characters after trimming", () => {
    const tooLong = sectionInputSchema.safeParse({
      name: ` ${"x".repeat(61)} `,
      kind: "inside",
      icon: "",
    });
    expect(tooLong.success).toBe(false);
    const ok = sectionInputSchema.safeParse({
      name: "x".repeat(60),
      kind: "inside",
      icon: "",
    });
    expect(ok.success).toBe(true);
  });

  it("rejects an invalid kind", () => {
    const result = sectionInputSchema.safeParse({
      name: "Attic",
      kind: "attic",
      icon: "",
    });
    expect(result.success).toBe(false);
  });

  it("maps an empty icon string to null", () => {
    const parsed = sectionInputSchema.parse({
      name: "Studio",
      kind: "inside",
      icon: "",
    });
    expect(parsed.icon).toBeNull();
  });

  it("rejects an unknown icon key", () => {
    const result = sectionInputSchema.safeParse({
      name: "Studio",
      kind: "inside",
      icon: "not-an-icon",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const { fieldErrors } = result.error.flatten();
      expect(fieldErrors.icon?.[0]).toBe("errorIconInvalid");
    }
  });
});

describe("reorderInputSchema", () => {
  const uuid = (n: number) =>
    `a0000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

  it("accepts a property id and an id list", () => {
    const parsed = reorderInputSchema.parse({
      property_id: uuid(1),
      section_ids: [uuid(2), uuid(3)],
    });
    expect(parsed.section_ids).toHaveLength(2);
  });

  it("rejects malformed uuids", () => {
    expect(
      reorderInputSchema.safeParse({
        property_id: "not-a-uuid",
        section_ids: [uuid(2)],
      }).success,
    ).toBe(false);
    expect(
      reorderInputSchema.safeParse({
        property_id: uuid(1),
        section_ids: ["nope"],
      }).success,
    ).toBe(false);
  });

  it("rejects lists longer than the per-property maximum", () => {
    const result = reorderInputSchema.safeParse({
      property_id: uuid(1),
      section_ids: Array.from(
        { length: MAX_SECTIONS_PER_PROPERTY + 1 },
        (_, i) => uuid(i + 10),
      ),
    });
    expect(result.success).toBe(false);
  });
});

describe("resolveSectionIcon", () => {
  it("returns the per-kind default when icon is null", () => {
    expect(resolveSectionIcon(null, "inside")).toBe(
      SECTION_ICONS[DEFAULT_ICON.inside],
    );
    expect(resolveSectionIcon(null, "outside")).toBe(
      SECTION_ICONS[DEFAULT_ICON.outside],
    );
  });

  it("returns the chosen icon when set", () => {
    expect(resolveSectionIcon("bath", "inside")).toBe(SECTION_ICONS.bath);
  });

  it("falls back to the default for unknown keys", () => {
    expect(resolveSectionIcon("bogus", "inside")).toBe(
      SECTION_ICONS[DEFAULT_ICON.inside],
    );
  });
});
