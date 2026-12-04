import { describe, expect, it } from "vitest";

import {
  buildWhatsAppUrl,
  deriveStayStatus,
  stayInputSchema,
} from "@/modules/stays/schema";

const validInput = {
  check_in: "2027-01-10",
  check_out: "2027-01-14",
  guest_name: "Ada",
  guest_phone: "+34600123456",
};

function parse(input: Record<string, unknown>) {
  return stayInputSchema.safeParse({
    guest_name: "",
    guest_phone: "",
    ...input,
  });
}

describe("stayInputSchema", () => {
  it("accepts a valid stay", () => {
    const result = parse(validInput);
    expect(result.success).toBe(true);
    expect(result.data?.guest_name).toBe("Ada");
    expect(result.data?.guest_phone).toBe("+34600123456");
  });

  it("rejects malformed dates", () => {
    expect(parse({ ...validInput, check_in: "10/01/2027" }).success).toBe(
      false,
    );
    expect(parse({ ...validInput, check_out: "" }).success).toBe(false);
  });

  it("requires check-out after check-in", () => {
    const sameDay = parse({ ...validInput, check_out: "2027-01-10" });
    expect(sameDay.success).toBe(false);
    const before = parse({ ...validInput, check_out: "2027-01-09" });
    expect(before.success).toBe(false);
    expect(before.error?.issues[0]?.message).toBe("errorCheckOutAfterCheckIn");
  });

  it("allows exactly 365 nights but not 366", () => {
    expect(
      parse({ check_in: "2027-01-01", check_out: "2028-01-01" }).success,
    ).toBe(true);
    const tooLong = parse({ check_in: "2027-01-01", check_out: "2028-01-02" });
    expect(tooLong.success).toBe(false);
    expect(tooLong.error?.issues[0]?.message).toBe("errorNightsMax");
  });

  it("trims the name and maps empty to null", () => {
    const result = parse({ ...validInput, guest_name: "  Ana  " });
    expect(result.data?.guest_name).toBe("Ana");
    const empty = parse({ ...validInput, guest_name: "   " });
    expect(empty.data?.guest_name).toBeNull();
  });

  it("rejects names over 100 chars", () => {
    expect(parse({ ...validInput, guest_name: "x".repeat(101) }).success).toBe(
      false,
    );
  });

  it("normalizes phone punctuation and keeps E.164", () => {
    const result = parse({
      ...validInput,
      guest_phone: "+34 600-123.456",
    });
    expect(result.success).toBe(true);
    expect(result.data?.guest_phone).toBe("+34600123456");
  });

  it("maps an empty phone to null", () => {
    const result = parse({ ...validInput, guest_phone: "  " });
    expect(result.data?.guest_phone).toBeNull();
  });

  it("rejects invalid phone numbers", () => {
    for (const phone of ["600123456", "+0123456", "+34abc", "+1"]) {
      const result = parse({ ...validInput, guest_phone: phone });
      expect(result.success, phone).toBe(false);
    }
  });
});

describe("deriveStayStatus", () => {
  const checkOut = "2027-01-14T10:00:00Z";

  it("returns cancelled for a cancelled stay", () => {
    expect(
      deriveStayStatus(
        { status: "cancelled", checkOut },
        new Date("2027-01-01T00:00:00Z"),
      ),
    ).toBe("cancelled");
  });

  it("returns expired for a stored expired status", () => {
    expect(
      deriveStayStatus(
        { status: "expired", checkOut },
        new Date("2027-01-01T00:00:00Z"),
      ),
    ).toBe("expired");
  });

  it("is active just before check_out + 12h and expired at it", () => {
    const graceEnd = new Date("2027-01-14T22:00:00Z");
    expect(
      deriveStayStatus(
        { status: "active", checkOut },
        new Date(graceEnd.getTime() - 1),
      ),
    ).toBe("active");
    expect(deriveStayStatus({ status: "active", checkOut }, graceEnd)).toBe(
      "expired",
    );
  });
});

describe("buildWhatsAppUrl", () => {
  it("keeps only the phone digits", () => {
    expect(buildWhatsAppUrl({ phone: "+34 600-123.456", message: "hi" })).toBe(
      "https://wa.me/34600123456?text=hi",
    );
  });

  it("uses the share form when there is no phone", () => {
    expect(buildWhatsAppUrl({ phone: null, message: "hi" })).toBe(
      "https://wa.me/?text=hi",
    );
  });

  it("URL-encodes the message", () => {
    const url = buildWhatsAppUrl({
      phone: null,
      message: "code 123 456 for Casa",
    });
    expect(url).toBe(
      `https://wa.me/?text=${encodeURIComponent("code 123 456 for Casa")}`,
    );
  });
});
