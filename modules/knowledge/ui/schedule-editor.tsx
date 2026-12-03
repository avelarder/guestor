"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { WEEKDAYS, type KnowledgeSchedule, type Weekday } from "../types";

const inputClass =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 min-h-11 w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-3";

// 2024-01-01 was a Monday; UTC keeps the labels timezone-stable.
const WEEKDAY_DATES = WEEKDAYS.map(
  (_day, index) => new Date(Date.UTC(2024, 0, 1 + index)),
);

export function ScheduleEditor({
  schedule,
  errors,
}: {
  schedule?: KnowledgeSchedule | null;
  errors: Record<string, string[] | undefined>;
}) {
  const t = useTranslations("knowledge");
  const locale = useLocale();
  const [freq, setFreq] = useState<"daily" | "weekly">(
    schedule?.freq ?? "weekly",
  );
  const [timeCount, setTimeCount] = useState(
    Math.min(4, Math.max(1, schedule?.times.length ?? 1)),
  );

  const weekdayFormatter = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    timeZone: "UTC",
  });

  const fieldError = (key: string) => errors[key]?.[0];

  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("scheduleLabel")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["daily", "weekly"] as const).map((value) => (
            <label
              key={value}
              className="border-border has-checked:border-primary has-checked:bg-accent flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm"
            >
              <input
                type="radio"
                name="schedule.freq"
                value={value}
                checked={freq === value}
                onChange={() => setFreq(value)}
                className="size-4"
              />
              {t(`freq.${value}`)}
            </label>
          ))}
        </div>
        {fieldError("schedule") && (
          <p className="text-destructive text-sm">
            {t(fieldError("schedule")!)}
          </p>
        )}
      </fieldset>

      {freq === "weekly" && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("weekdaysLabel")}</legend>
          <div className="grid grid-cols-4 gap-2">
            {WEEKDAYS.map((day: Weekday, index) => (
              <label
                key={day}
                className="border-border has-checked:border-primary has-checked:bg-accent flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 text-sm"
              >
                <input
                  type="checkbox"
                  name="schedule.by_day"
                  value={day}
                  defaultChecked={schedule?.by_day?.includes(day)}
                  className="size-4"
                />
                {weekdayFormatter.format(WEEKDAY_DATES[index])}
              </label>
            ))}
          </div>
          {fieldError("schedule.by_day") && (
            <p id="schedule-by_day-error" className="text-destructive text-sm">
              {t(fieldError("schedule.by_day")!)}
            </p>
          )}
        </fieldset>
      )}

      <div className="space-y-2">
        <span className="block text-sm font-medium">{t("timesLabel")}</span>
        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: timeCount }, (_, index) => (
            <input
              key={index}
              name="schedule.time"
              type="time"
              defaultValue={schedule?.times[index] ?? ""}
              aria-label={t("timeLabel", { index: index + 1 })}
              className={inputClass}
            />
          ))}
        </div>
        {timeCount < 4 && (
          <button
            type="button"
            onClick={() => setTimeCount(timeCount + 1)}
            className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
          >
            {t("addTime")}
          </button>
        )}
        {(fieldError("schedule.times") || fieldError("schedule")) && (
          <p id="schedule-times-error" className="text-destructive text-sm">
            {t(fieldError("schedule.times") ?? fieldError("schedule")!)}
          </p>
        )}
      </div>
    </div>
  );
}
