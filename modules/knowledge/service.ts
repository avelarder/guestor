import { getTranslations } from "next-intl/server";

import * as Sentry from "@sentry/nextjs";

import { inngest, knowledgeSavedEvent } from "@/lib/inngest/client";
import { logger } from "@/lib/telemetry";
import { getOwnProperty } from "@/modules/properties/repo";
import { getOwnSection } from "@/modules/sections/repo";

import {
  applyKnowledgeTemplateRpc,
  countOwnKnowledgeItems,
  insertKnowledgeItem,
  listOwnKnowledgeItems,
  softDeleteKnowledgeItem,
  updateKnowledgeItem,
  type KnowledgeItemWrite,
} from "./repo";
import { knowledgeItemInputSchema } from "./schema";
import { buildTemplate } from "./templates";
import {
  MAX_KNOWLEDGE_ITEMS_PER_PROPERTY,
  type KnowledgeSchedule,
  type KnowledgeType,
  type TemplatePackId,
  type Weekday,
} from "./types";

export class KnowledgeItemNotFoundError extends Error {
  constructor() {
    super("knowledge item not found");
    this.name = "KnowledgeItemNotFoundError";
  }
}

export class KnowledgeLimitError extends Error {
  constructor() {
    super("knowledge item limit reached");
    this.name = "KnowledgeLimitError";
  }
}

export class InvalidSectionError extends Error {
  constructor() {
    super("section is not part of this property");
    this.name = "InvalidSectionError";
  }
}

export class TemplateNotEmptyError extends Error {
  constructor() {
    super("template can only be applied to an empty knowledge base");
    this.name = "TemplateNotEmptyError";
  }
}

export class SectionLimitError extends Error {
  constructor() {
    super("section limit reached");
    this.name = "SectionLimitError";
  }
}

function errorCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
  ) {
    return (error as { code: string }).code;
  }
  return undefined;
}

// Best effort, like emitMediaUploaded: index.reconcile re-queues drifted
// sources, so a failed send must never fail the admin action.
export async function emitKnowledgeSaved(
  itemId: string,
  propertyId: string,
): Promise<void> {
  try {
    await inngest.send(knowledgeSavedEvent.create({ itemId, propertyId }));
  } catch (error) {
    logger.warn("knowledge.saved send failed", { itemId, error });
    Sentry.captureMessage("knowledge.saved send failed", {
      level: "warning",
      extra: { itemId, propertyId },
    });
  }
}

// One batched send for all of the property's items (template apply).
export async function emitKnowledgeSavedForProperty(
  propertyId: string,
): Promise<void> {
  try {
    const items = await listOwnKnowledgeItems(propertyId);
    if (items.length === 0) return;
    await inngest.send(
      items.map((item) =>
        knowledgeSavedEvent.create({ itemId: item.id, propertyId }),
      ),
    );
  } catch (error) {
    logger.warn("knowledge.saved batch send failed", { propertyId, error });
    Sentry.captureMessage("knowledge.saved batch send failed", {
      level: "warning",
      extra: { propertyId },
    });
  }
}

async function assertValidSection(
  propertyId: string,
  sectionId: string | null,
): Promise<void> {
  if (sectionId === null) return;
  const section = await getOwnSection(propertyId, sectionId);
  if (!section) throw new InvalidSectionError();
}

export async function createKnowledgeItem(
  propertyId: string,
  input: KnowledgeItemWrite & { type: KnowledgeType },
): Promise<{ id: string }> {
  if (
    (await countOwnKnowledgeItems(propertyId)) >=
    MAX_KNOWLEDGE_ITEMS_PER_PROPERTY
  ) {
    throw new KnowledgeLimitError();
  }
  await assertValidSection(propertyId, input.section_id);
  const created = await insertKnowledgeItem(propertyId, input);
  await emitKnowledgeSaved(created.id, propertyId);
  return created;
}

export async function editKnowledgeItem(
  propertyId: string,
  itemId: string,
  input: KnowledgeItemWrite,
): Promise<void> {
  await assertValidSection(propertyId, input.section_id);
  const updated = await updateKnowledgeItem(itemId, input);
  if (!updated) throw new KnowledgeItemNotFoundError();
  await emitKnowledgeSaved(itemId, propertyId);
}

export async function deleteKnowledgeItem(
  itemId: string,
  propertyId: string,
): Promise<void> {
  try {
    await softDeleteKnowledgeItem(itemId);
  } catch (error) {
    if (errorCode(error) === "42501") throw new KnowledgeItemNotFoundError();
    throw error;
  }
  await emitKnowledgeSaved(itemId, propertyId);
}

export async function applyTemplate(
  propertyId: string,
  packId: TemplatePackId,
): Promise<void> {
  const property = await getOwnProperty(propertyId);
  if (!property) throw new KnowledgeItemNotFoundError();

  const t = await getTranslations({
    locale: property.defaultLocale,
    namespace: "knowledgeTemplates",
  });
  const pack = buildTemplate(packId, t);

  // Validate every item against the same schemas the form uses so invalid
  // pack content can never reach the RPC.
  for (const item of pack.items) {
    const parsed = knowledgeItemInputSchema.safeParse(item);
    if (!parsed.success) {
      throw new Error(
        `invalid template item "${item.title}": ${parsed.error.message}`,
      );
    }
  }

  try {
    await applyKnowledgeTemplateRpc(propertyId, pack.sections, pack.items);
  } catch (error) {
    const code = errorCode(error);
    if (code === "23505") throw new TemplateNotEmptyError();
    if (code === "54000") throw new SectionLimitError();
    if (code === "42501") throw new KnowledgeItemNotFoundError();
    throw error;
  }
  await emitKnowledgeSavedForProperty(propertyId);
}

// ---------------------------------------------------------------------------
// Schedule helpers for the guest pages (issue #13). Pure functions so they
// are unit-tested without a database.
// ---------------------------------------------------------------------------

const WEEKDAY_INDEX: Record<Weekday, number> = {
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
  SU: 0,
};

const tzFormatters = new Map<string, Intl.DateTimeFormat>();

function tzFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = tzFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    tzFormatters.set(timeZone, fmt);
  }
  return fmt;
}

function zonedParts(
  instant: Date,
  timeZone: string,
): { year: number; month: number; day: number } {
  const parts = tzFormatter(timeZone).formatToParts(instant);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

// The UTC instant at which wall clock `hh:mm` occurs on the civil date
// (year, month, day) in `timeZone`. Two fixed-point iterations settle the
// offset even across DST transitions.
function zonedInstant(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let i = 0; i < 2; i++) {
    const parts = tzFormatter(timeZone)
      .formatToParts(new Date(guess))
      .filter((p) => p.type !== "literal");
    const values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const asUtc = Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute),
      Number(values.second),
    );
    guess += target - asUtc;
  }
  return new Date(guess);
}

// Next instant at or after `now` matching the schedule in `timeZone`.
// Returns null when nothing matches within a year (should not happen for a
// schema-valid schedule, which always has times).
export function nextOccurrence(
  schedule: KnowledgeSchedule,
  now: Date,
  timeZone: string,
): Date | null {
  if (schedule.times.length === 0) return null;
  const days = new Set(
    schedule.freq === "weekly"
      ? (schedule.by_day ?? []).map((d) => WEEKDAY_INDEX[d])
      : [0, 1, 2, 3, 4, 5, 6],
  );
  if (days.size === 0) return null;

  const start = zonedParts(now, timeZone);
  const sortedTimes = [...schedule.times].sort();
  // One extra year covers a weekly schedule whose only day already passed.
  for (let offset = 0; offset <= 370; offset++) {
    const date = new Date(
      Date.UTC(start.year, start.month - 1, start.day + offset),
    );
    if (!days.has(date.getUTCDay())) continue;
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDate();
    for (const time of sortedTimes) {
      const [hour = "0", minute = "0"] = time.split(":");
      const instant = zonedInstant(
        year,
        month,
        day,
        Number(hour),
        Number(minute),
        timeZone,
      );
      if (instant.getTime() >= now.getTime()) return instant;
    }
  }
  return null;
}

const REFERENCE_MONDAY_UTC = Date.UTC(2024, 0, 1); // 2024-01-01 was a Monday

function weekdayName(weekday: Weekday, locale: string): string {
  const jsDay = WEEKDAY_INDEX[weekday];
  // Shift the reference Monday to the wanted weekday; Sunday wraps forward.
  const offset = jsDay === 0 ? 6 : jsDay - 1;
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    timeZone: "UTC",
  }).format(new Date(REFERENCE_MONDAY_UTC + offset * 86_400_000));
}

// Human-readable recurrence, localized via Intl. Weekly schedules list the
// localized weekday names; daily schedules return the times only (the caller
// wraps them in its translated "every day" label).
export function formatRecurrence(
  schedule: KnowledgeSchedule,
  locale: string,
): string {
  const times = [...schedule.times].sort().join(", ");
  if (schedule.freq === "daily") return times;
  const days = (schedule.by_day ?? [])
    .map((d) => weekdayName(d, locale))
    .join(", ");
  return `${days} · ${times}`;
}
