import { describe, expect, it } from "vitest";

import { formatRecurrence, nextOccurrence } from "@/modules/knowledge/service";
import type { KnowledgeSchedule } from "@/modules/knowledge/types";

const TZ = "UTC";

function daily(...times: string[]): KnowledgeSchedule {
  return { freq: "daily", times };
}

function weekly(days: string[], times: string[]): KnowledgeSchedule {
  return {
    freq: "weekly",
    by_day: days as KnowledgeSchedule["by_day"],
    times,
  };
}

describe("nextOccurrence", () => {
  it("returns today's later time for a daily schedule", () => {
    const now = new Date("2025-06-10T07:00:00Z"); // Tuesday
    expect(nextOccurrence(daily("08:00"), now, TZ)?.toISOString()).toBe(
      "2025-06-10T08:00:00.000Z",
    );
  });

  it("rolls to tomorrow once all of today's times passed", () => {
    const now = new Date("2025-06-10T09:00:00Z");
    expect(nextOccurrence(daily("08:00"), now, TZ)?.toISOString()).toBe(
      "2025-06-11T08:00:00.000Z",
    );
  });

  it("picks the next of multiple times on the same day", () => {
    const now = new Date("2025-06-10T09:00:00Z");
    expect(
      nextOccurrence(daily("18:00", "08:00"), now, TZ)?.toISOString(),
    ).toBe("2025-06-10T18:00:00.000Z");
  });

  it("returns the occurrence at exactly now", () => {
    const now = new Date("2025-06-10T08:00:00Z");
    expect(nextOccurrence(daily("08:00"), now, TZ)?.toISOString()).toBe(
      "2025-06-10T08:00:00.000Z",
    );
  });

  it("honours weekly by_day", () => {
    // Tuesday 2025-06-10; only Wednesday scheduled.
    const now = new Date("2025-06-10T12:00:00Z");
    expect(
      nextOccurrence(weekly(["WE"], ["08:00"]), now, TZ)?.toISOString(),
    ).toBe("2025-06-11T08:00:00.000Z");
  });

  it("wraps across the week", () => {
    // Saturday 2025-06-14; next Monday is the 16th.
    const now = new Date("2025-06-14T12:00:00Z");
    expect(
      nextOccurrence(weekly(["MO"], ["08:00"]), now, TZ)?.toISOString(),
    ).toBe("2025-06-16T08:00:00.000Z");
  });

  it("returns null for an empty times list", () => {
    const now = new Date("2025-06-10T07:00:00Z");
    expect(nextOccurrence({ freq: "daily", times: [] }, now, TZ)).toBeNull();
  });

  it("is DST-safe in Europe/Madrid (spring forward)", () => {
    // 2025-03-30 clocks jump 02:00→03:00. A 07:30 daily time on Sunday
    // 2025-03-30 must land on the right instant (06:30 UTC, UTC+2 after the
    // change).
    const now = new Date("2025-03-29T12:00:00Z"); // Saturday noon UTC
    const next = nextOccurrence(daily("07:30"), now, "Europe/Madrid");
    expect(next?.toISOString()).toBe("2025-03-30T05:30:00.000Z");
  });

  it("is DST-safe in Europe/Madrid (fall back)", () => {
    // 2025-10-26 clocks go back. A daily 08:00 is at 07:00 UTC (UTC+1).
    const now = new Date("2025-10-25T12:00:00Z");
    const next = nextOccurrence(daily("08:00"), now, "Europe/Madrid");
    expect(next?.toISOString()).toBe("2025-10-26T07:00:00.000Z");
  });
});

describe("formatRecurrence", () => {
  it("returns the times for a daily schedule", () => {
    expect(formatRecurrence(daily("18:00", "08:00"), "en")).toBe(
      "08:00, 18:00",
    );
  });

  it("localizes weekday names in en", () => {
    expect(formatRecurrence(weekly(["MO", "WE"], ["08:00"]), "en")).toBe(
      "Monday, Wednesday · 08:00",
    );
  });

  it("localizes weekday names in es", () => {
    expect(formatRecurrence(weekly(["MO", "WE"], ["08:00"]), "es")).toBe(
      "lunes, miércoles · 08:00",
    );
  });
});
