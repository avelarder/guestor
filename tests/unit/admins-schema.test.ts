import { describe, expect, it } from "vitest";

import { emailSchema, profileSchema } from "@/modules/admins/schema";

describe("profileSchema.name", () => {
  it("trims and accepts a normal name", () => {
    const result = profileSchema.safeParse({ name: "  Ana  ", phone: "" });
    expect(result.success).toBe(true);
    expect(result.data?.name).toBe("Ana");
  });

  it("rejects an empty or whitespace-only name", () => {
    expect(profileSchema.safeParse({ name: "", phone: "" }).success).toBe(
      false,
    );
    expect(profileSchema.safeParse({ name: "   ", phone: "" }).success).toBe(
      false,
    );
  });

  it("rejects names longer than 100 characters", () => {
    expect(
      profileSchema.safeParse({ name: "a".repeat(101), phone: "" }).success,
    ).toBe(false);
    expect(
      profileSchema.safeParse({ name: "a".repeat(100), phone: "" }).success,
    ).toBe(true);
  });
});

describe("profileSchema.phone", () => {
  it("normalizes spaces, dashes, dots and parentheses", () => {
    const result = profileSchema.safeParse({
      name: "Ana",
      phone: "+34 600-111-222",
    });
    expect(result.success).toBe(true);
    expect(result.data?.phone).toBe("+34600111222");

    expect(
      profileSchema.safeParse({ name: "Ana", phone: "+34 (600) 111.222" }).data
        ?.phone,
    ).toBe("+34600111222");
  });

  it("saves an empty phone as null", () => {
    const result = profileSchema.safeParse({ name: "Ana", phone: "  " });
    expect(result.success).toBe(true);
    expect(result.data?.phone).toBeNull();
  });

  it.each([
    "600111222",
    "+01234567",
    "+1",
    "+1234567890123456",
    "+34600abc",
    "+34 600",
  ])("rejects %s", (phone) => {
    expect(profileSchema.safeParse({ name: "Ana", phone }).success).toBe(false);
  });
});

describe("emailSchema", () => {
  it("accepts a valid email", () => {
    expect(emailSchema.safeParse({ email: "a@b.co" }).success).toBe(true);
  });

  it.each(["", "nope", "a@b", "@b.com"])("rejects %s", (email) => {
    expect(emailSchema.safeParse({ email }).success).toBe(false);
  });
});
