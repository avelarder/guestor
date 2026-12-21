import { z } from "zod";

import { WEEKDAYS, type KnowledgeSchedule } from "./types";

export {
  KNOWLEDGE_TYPES,
  MAX_KNOWLEDGE_ITEMS_PER_PROPERTY,
  WEEKDAYS,
} from "./types";
export type {
  KnowledgeItem,
  KnowledgeSchedule,
  KnowledgeType,
  KnowledgeVisibility,
  TemplatePackId,
  Weekday,
} from "./types";
export { isTemplatePackId, TEMPLATE_PACKS } from "./types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PHONE_PATTERN = /^\+?[0-9][0-9 ()-]{1,19}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const HTTPS_PATTERN = /^https:\/\//i;

const titleField = z
  .string()
  .trim()
  .min(1, "errorTitleRequired")
  .max(120, "errorTitleTooLong");

const bodyField = z.string().max(5000, "errorBodyTooLong");
const requiredBodyField = z
  .string()
  .trim()
  .min(1, "errorBodyRequired")
  .max(5000, "errorBodyTooLong");

const visibilityField = z.enum(
  ["public", "stay_only"],
  "errorVisibilityInvalid",
);

const optionalText = (max: number, error: string) =>
  z
    .string()
    .trim()
    .max(max, error)
    .transform((value) => (value === "" ? undefined : value));

const optionalPhone = z
  .string()
  .trim()
  .transform((value) => (value === "" ? undefined : value))
  .pipe(z.optional(z.string().regex(PHONE_PATTERN, "errorPhoneInvalid")));

const optionalEmail = z
  .string()
  .trim()
  .transform((value) => (value === "" ? undefined : value))
  .pipe(z.optional(z.email("errorEmailInvalid")));

const optionalHttpsUrl = (max: number, error: string) =>
  z
    .string()
    .trim()
    .max(max, "errorUrlTooLong")
    .transform((value) => (value === "" ? undefined : value))
    .pipe(
      z.optional(
        z.string().refine((value) => HTTPS_PATTERN.test(value), error),
      ),
    );

export const instructionDataSchema = z.strictObject({
  steps: z
    .array(
      z
        .string()
        .trim()
        .min(1, "errorStepRequired")
        .max(200, "errorStepTooLong"),
    )
    .max(20, "errorStepsTooMany"),
});

export const scheduleDataSchema = z.strictObject({});

const weekdaySchema = z.enum(WEEKDAYS, "errorByDayInvalid");
const timeSchema = z.string().regex(TIME_PATTERN, "errorTimeInvalid");

function uniqueTimes(times: string[]): boolean {
  return new Set(times).size === times.length;
}

function uniqueDays(days: string[]): boolean {
  return new Set(days).size === days.length;
}

const timesField = z
  .array(timeSchema)
  .min(1, "errorTimesRequired")
  .max(4, "errorTimesMax")
  .refine(uniqueTimes, "errorTimesUnique")
  .transform((times) => [...times].sort());

export const scheduleSchema = z.discriminatedUnion("freq", [
  z
    .strictObject({
      freq: z.literal("daily"),
      times: timesField,
    })
    .transform((value) => value as KnowledgeSchedule),
  z
    .strictObject({
      freq: z.literal("weekly"),
      by_day: z
        .array(weekdaySchema)
        .min(1, "errorByDayRequired")
        .max(7, "errorByDayInvalid")
        .refine(uniqueDays, "errorByDayInvalid"),
      times: timesField,
    })
    .transform((value) => value as KnowledgeSchedule),
]);

export const itemLocationDataSchema = z.strictObject({
  item: z
    .string()
    .trim()
    .min(1, "errorItemRequired")
    .max(80, "errorItemTooLong"),
  location: z
    .string()
    .trim()
    .min(1, "errorLocationRequired")
    .max(200, "errorLocationTooLong"),
});

export const applianceDataSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, "errorNameRequired")
    .max(80, "errorNameTooLong"),
  brand: optionalText(80, "errorBrandTooLong").optional(),
  model: optionalText(80, "errorModelTooLong").optional(),
  manual_url: optionalHttpsUrl(500, "errorManualUrlInvalid").optional(),
});

export const contactDataSchema = z
  .strictObject({
    name: z
      .string()
      .trim()
      .min(1, "errorNameRequired")
      .max(80, "errorNameTooLong"),
    role: optionalText(80, "errorRoleTooLong").optional(),
    phone: optionalPhone.optional(),
    email: optionalEmail.optional(),
    url: optionalHttpsUrl(500, "errorUrlInvalid").optional(),
  })
  .check((ctx) => {
    const { phone, email, url } = ctx.value;
    if (phone === undefined && email === undefined && url === undefined) {
      ctx.issues.push({
        code: "custom",
        message: "errorContactMethodRequired",
        input: ctx.value,
        path: ["contact_methods"],
      });
    }
  });

export const ruleDataSchema = z.strictObject({});

export const emergencyDataSchema = z
  .strictObject({
    phone: optionalPhone.optional(),
    address: optionalText(200, "errorAddressTooLong").optional(),
  })
  .check((ctx) => {
    const { phone, address } = ctx.value;
    if (phone === undefined && address === undefined) {
      ctx.issues.push({
        code: "custom",
        message: "errorEmergencyInfoRequired",
        input: ctx.value,
        path: ["emergency_info"],
      });
    }
  });

export const faqDataSchema = z.strictObject({});

const sectionIdField = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : value))
  .pipe(
    z.union([z.null(), z.string().regex(UUID_PATTERN, "errorSectionInvalid")]),
  );

const sectionKeyField = z
  .union([z.null(), z.string().trim()])
  .optional()
  .transform((value) => (value ? value : null));

const shared = {
  title: titleField,
  visibility: visibilityField,
  checkin_essential: z
    .boolean()
    .optional()
    .transform((value) => value ?? false),
  section_id: sectionIdField.optional().transform((v) => v ?? null),
  section_key: sectionKeyField,
};

export const knowledgeItemInputSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...shared,
    type: z.literal("instruction"),
    body_md: bodyField,
    data: instructionDataSchema,
    schedule: z.null(),
  }),
  z.strictObject({
    ...shared,
    type: z.literal("schedule"),
    body_md: bodyField,
    data: scheduleDataSchema,
    schedule: scheduleSchema,
  }),
  z.strictObject({
    ...shared,
    type: z.literal("item_location"),
    body_md: bodyField,
    data: itemLocationDataSchema,
    schedule: z.null(),
  }),
  z.strictObject({
    ...shared,
    type: z.literal("appliance"),
    body_md: bodyField,
    data: applianceDataSchema,
    schedule: z.null(),
  }),
  z.strictObject({
    ...shared,
    type: z.literal("contact"),
    body_md: bodyField,
    data: contactDataSchema,
    schedule: z.null(),
  }),
  z.strictObject({
    ...shared,
    type: z.literal("rule"),
    body_md: bodyField,
    data: ruleDataSchema,
    schedule: z.null(),
  }),
  z.strictObject({
    ...shared,
    type: z.literal("emergency"),
    body_md: bodyField,
    data: emergencyDataSchema,
    schedule: z.null(),
  }),
  z.strictObject({
    ...shared,
    type: z.literal("faq"),
    body_md: requiredBodyField,
    data: faqDataSchema,
    schedule: z.null(),
  }),
]);

export type KnowledgeItemInput = z.infer<typeof knowledgeItemInputSchema>;

const WEEKDAY_ORDER = new Map<string, number>(
  WEEKDAYS.map((day, index) => [day, index]),
);

// 2024-01-01 was a Monday; using UTC keeps the weekday names stable
// regardless of the host timezone.
const WEEKDAY_DATES = WEEKDAYS.map(
  (_day, index) => new Date(Date.UTC(2024, 0, 1 + index)),
);

export function formatSchedule(
  schedule: KnowledgeSchedule,
  locale: string,
  dailyLabel = "Daily",
): string {
  const times = schedule.times.join(", ");
  if (schedule.freq === "daily") {
    return `${dailyLabel} · ${times}`;
  }
  const formatter = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    timeZone: "UTC",
  });
  const days = [...(schedule.by_day ?? [])]
    .sort((a, b) => (WEEKDAY_ORDER.get(a) ?? 0) - (WEEKDAY_ORDER.get(b) ?? 0))
    .map((day) => formatter.format(WEEKDAY_DATES[WEEKDAY_ORDER.get(day) ?? 0]));
  return `${days.join(", ")} · ${times}`;
}
