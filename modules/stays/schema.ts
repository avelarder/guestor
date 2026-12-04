import { z } from "zod";

// Spaces are stripped before validation; anything else that is not exactly
// six digits is rejected.
export const verifyStayCodeSchema = z.object({
  slug: z.string().min(1),
  code: z
    .string()
    .transform((value) => value.replace(/\s/g, ""))
    .pipe(z.string().regex(/^\d{6}$/)),
});

export const STAY_STATUSES = ["active", "cancelled", "expired"] as const;
export type StayStatus = (typeof STAY_STATUSES)[number];

export type StaySummary = {
  id: string;
  propertyId: string;
  guestName: string | null;
  guestPhone: string | null;
  checkIn: string;
  checkOut: string;
  status: StayStatus;
};

export type StayInput = {
  check_in: string;
  check_out: string;
  guest_name: string | null;
  guest_phone: string | null;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;
const MAX_NIGHTS = 365;

function toDayNumber(value: string): number {
  return Date.parse(`${value}T00:00:00Z`) / 86_400_000;
}

export const stayInputSchema = z
  .object({
    check_in: z.string().regex(DATE_PATTERN, "errorCheckInInvalid"),
    check_out: z.string().regex(DATE_PATTERN, "errorCheckOutInvalid"),
    guest_name: z
      .string()
      .trim()
      .max(100, "errorGuestNameTooLong")
      .transform((value) => (value === "" ? null : value)),
    guest_phone: z
      .string()
      .transform((value) => value.replace(/[\s\-.()]/g, ""))
      .transform((value) => (value === "" ? null : value))
      .refine(
        (value) => value === null || PHONE_PATTERN.test(value),
        "errorPhoneInvalid",
      ),
  })
  .check((ctx) => {
    const { check_in, check_out } = ctx.value;
    if (!DATE_PATTERN.test(check_in) || !DATE_PATTERN.test(check_out)) {
      return;
    }
    const nights = toDayNumber(check_out) - toDayNumber(check_in);
    if (nights <= 0) {
      ctx.issues.push({
        code: "custom",
        message: "errorCheckOutAfterCheckIn",
        input: check_out,
        path: ["check_out"],
      });
    } else if (nights > MAX_NIGHTS) {
      ctx.issues.push({
        code: "custom",
        message: "errorNightsMax",
        input: check_out,
        path: ["check_out"],
      });
    }
  });

const GRACE_PERIOD_MS = 12 * 60 * 60 * 1000;

export function deriveStayStatus(
  stay: Pick<StaySummary, "status" | "checkOut">,
  now: Date = new Date(),
): StayStatus {
  if (stay.status === "cancelled") return "cancelled";
  if (stay.status === "expired") return "expired";
  if (now.getTime() >= new Date(stay.checkOut).getTime() + GRACE_PERIOD_MS) {
    return "expired";
  }
  return "active";
}

export function formatStayDate(
  iso: string,
  locale: string,
  timeZone: string,
): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(new Date(iso));
}

export function buildWhatsAppUrl({
  phone,
  message,
}: {
  phone: string | null;
  message: string;
}): string {
  const digits = phone?.replace(/\D/g, "") ?? "";
  const base = digits ? `https://wa.me/${digits}` : "https://wa.me/";
  return `${base}?text=${encodeURIComponent(message)}`;
}
