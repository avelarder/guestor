import { createHmac } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

const { randomIntMock, envMock } = vi.hoisted(() => ({
  randomIntMock: vi.fn((_min: number, _max: number) => 42),
  envMock: { STAY_CODE_PEPPER: "test-pepper" },
}));

vi.mock("node:crypto", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:crypto")>();
  return { ...original, randomInt: randomIntMock };
});

vi.mock("@/lib/env", () => ({
  env: envMock,
}));

import { generateStayCode, hashStayCode } from "@/lib/crypto";

describe("generateStayCode", () => {
  it("returns a zero-padded 6-digit code", () => {
    randomIntMock.mockReturnValue(42);
    expect(generateStayCode()).toBe("000042");
  });

  it("keeps six digits for the top of the range", () => {
    randomIntMock.mockReturnValue(999_999);
    expect(generateStayCode()).toBe("999999");
  });
});

describe("hashStayCode", () => {
  const propertyId = "a0000000-0000-0000-0000-000000000010";

  it("returns a 64-char hex digest", () => {
    expect(hashStayCode(propertyId, "123456")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("is deterministic for the same property and code", () => {
    expect(hashStayCode(propertyId, "123456")).toBe(
      hashStayCode(propertyId, "123456"),
    );
  });

  it("equals an independently computed HMAC of <propertyId>:<code>", () => {
    const expected = createHmac("sha256", "test-pepper")
      .update(`${propertyId}:123456`)
      .digest("hex");
    expect(hashStayCode(propertyId, "123456")).toBe(expected);
  });

  it("differs per property id", () => {
    const other = "b0000000-0000-0000-0000-000000000010";
    expect(hashStayCode(propertyId, "123456")).not.toBe(
      hashStayCode(other, "123456"),
    );
  });

  it("differs per pepper", () => {
    const first = hashStayCode(propertyId, "123456");
    envMock.STAY_CODE_PEPPER = "other-pepper";
    try {
      expect(hashStayCode(propertyId, "123456")).not.toBe(first);
    } finally {
      envMock.STAY_CODE_PEPPER = "test-pepper";
    }
  });

  it("throws a clear error when the pepper is missing", () => {
    envMock.STAY_CODE_PEPPER = "";
    try {
      expect(() => hashStayCode(propertyId, "123456")).toThrow(
        "STAY_CODE_PEPPER is not set",
      );
    } finally {
      envMock.STAY_CODE_PEPPER = "test-pepper";
    }
  });

  it("never contains the plain code", () => {
    expect(hashStayCode(propertyId, "123456")).not.toContain("123456");
  });
});
