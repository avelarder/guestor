import { describe, expect, it } from "vitest";

import {
  formatSchedule,
  knowledgeItemInputSchema,
  type KnowledgeItemInput,
} from "@/modules/knowledge/schema";

function parse(value: unknown) {
  return knowledgeItemInputSchema.safeParse(value);
}

function base(
  type: string,
  data: unknown,
  extra: Record<string, unknown> = {},
) {
  return {
    type,
    title: "Title",
    body_md: "",
    visibility: "public",
    section_id: "",
    data,
    schedule: null,
    ...extra,
  };
}

describe("common fields", () => {
  it("accepts a minimal rule item", () => {
    const result = parse(base("rule", {}));
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.section_id).toBeNull();
      expect(result.data.visibility).toBe("public");
    }
  });

  it("trims the title and rejects empty or overlong titles", () => {
    expect(parse(base("rule", {}, { title: "   " })).success).toBe(false);
    expect(parse(base("rule", {}, { title: "x".repeat(121) })).success).toBe(
      false,
    );
    const ok = parse(base("rule", {}, { title: "  hi  " }));
    expect(ok.success && ok.data.title === "hi").toBe(true);
  });

  it("rejects bodies over 5000 chars and bad visibility", () => {
    expect(parse(base("rule", {}, { body_md: "x".repeat(5001) })).success).toBe(
      false,
    );
    expect(parse(base("rule", {}, { visibility: "secret" })).success).toBe(
      false,
    );
  });

  it("rejects a malformed section id and unknown keys in data", () => {
    expect(parse(base("rule", {}, { section_id: "not-a-uuid" })).success).toBe(
      false,
    );
    expect(parse(base("rule", { bogus: 1 })).success).toBe(false);
    expect(
      parse(base("instruction", { steps: ["a"], extra: "nope" })).success,
    ).toBe(false);
  });

  it("rejects a schedule object on non-schedule types", () => {
    expect(
      parse(
        base(
          "rule",
          {},
          {
            schedule: { freq: "daily", times: ["08:00"] },
          },
        ),
      ).success,
    ).toBe(false);
  });
});

describe("instruction", () => {
  it("accepts steps and rejects too many or overlong ones", () => {
    expect(parse(base("instruction", { steps: ["a", "b"] })).success).toBe(
      true,
    );
    expect(
      parse(base("instruction", { steps: Array(21).fill("a") })).success,
    ).toBe(false);
    expect(
      parse(base("instruction", { steps: ["x".repeat(201)] })).success,
    ).toBe(false);
    expect(parse(base("instruction", { steps: [] })).success).toBe(true);
  });
});

describe("schedule", () => {
  it("requires a schedule on schedule items", () => {
    expect(parse(base("schedule", {}, { schedule: null })).success).toBe(false);
  });

  it("accepts weekly with weekdays and sorts times", () => {
    const result = parse(
      base(
        "schedule",
        {},
        {
          schedule: {
            freq: "weekly",
            by_day: ["FR", "TU"],
            times: ["19:00", "07:00"],
          },
        },
      ),
    );
    expect(result.success).toBe(true);
    if (result.success && result.data.type === "schedule") {
      expect(result.data.schedule.times).toEqual(["07:00", "19:00"]);
    }
  });

  it("requires by_day for weekly and rejects it for daily", () => {
    expect(
      parse(
        base(
          "schedule",
          {},
          { schedule: { freq: "weekly", times: ["08:00"] } },
        ),
      ).success,
    ).toBe(false);
    expect(
      parse(
        base(
          "schedule",
          {},
          {
            schedule: { freq: "daily", by_day: ["MO"], times: ["08:00"] },
          },
        ),
      ).success,
    ).toBe(false);
    expect(
      parse(
        base("schedule", {}, { schedule: { freq: "daily", times: ["08:00"] } }),
      ).success,
    ).toBe(true);
  });

  it("rejects bad times, duplicates, and more than 4", () => {
    const sched = (times: string[], by_day = ["MO"]) =>
      parse(
        base(
          "schedule",
          {},
          {
            schedule: { freq: "weekly", by_day, times },
          },
        ),
      );
    expect(sched([]).success).toBe(false);
    expect(sched(["25:00"]).success).toBe(false);
    expect(sched(["8:00"]).success).toBe(false);
    expect(sched(["08:00", "08:00"]).success).toBe(false);
    expect(sched(["01:00", "02:00", "03:00", "04:00", "05:00"]).success).toBe(
      false,
    );
    expect(sched(["08:00"], []).success).toBe(false);
    expect(sched(["08:00"], ["MO", "MO"]).success).toBe(false);
  });
});

describe("item_location / appliance", () => {
  it("requires item and location", () => {
    expect(
      parse(base("item_location", { item: "Iron", location: "Closet" }))
        .success,
    ).toBe(true);
    expect(
      parse(base("item_location", { item: "", location: "Closet" })).success,
    ).toBe(false);
    expect(
      parse(base("item_location", { item: "x".repeat(81), location: "Closet" }))
        .success,
    ).toBe(false);
    expect(
      parse(base("item_location", { item: "Iron", location: "x".repeat(201) }))
        .success,
    ).toBe(false);
  });

  it("validates appliance fields and https-only manual URLs", () => {
    expect(
      parse(
        base("appliance", {
          name: "Oven",
          brand: "Bosch",
          model: "HBG",
          manual_url: "https://example.com/m.pdf",
        }),
      ).success,
    ).toBe(true);
    expect(parse(base("appliance", { name: "" })).success).toBe(false);
    expect(
      parse(base("appliance", { name: "Oven", manual_url: "http://x.com" }))
        .success,
    ).toBe(false);
    expect(
      parse(base("appliance", { name: "Oven", brand: "x".repeat(81) })).success,
    ).toBe(false);
  });
});

describe("contact / emergency", () => {
  it("requires at least one contact method", () => {
    expect(parse(base("contact", { name: "Ana" })).success).toBe(false);
    expect(
      parse(base("contact", { name: "Ana", phone: "+34 600 000 000" })).success,
    ).toBe(true);
    expect(
      parse(base("contact", { name: "Ana", email: "a@b.co" })).success,
    ).toBe(true);
    expect(
      parse(base("contact", { name: "Ana", url: "https://a.co" })).success,
    ).toBe(true);
  });

  it("accepts 112 and rejects bad phones, emails and non-https urls", () => {
    const c = (data: unknown) => parse(base("contact", data));
    expect(c({ name: "E", phone: "112" }).success).toBe(true);
    expect(c({ name: "E", phone: "call me" }).success).toBe(false);
    expect(c({ name: "E", email: "nope" }).success).toBe(false);
    expect(c({ name: "E", url: "http://x.co" }).success).toBe(false);
  });

  it("requires at least a phone or an address for emergencies", () => {
    expect(parse(base("emergency", {})).success).toBe(false);
    expect(parse(base("emergency", { phone: "112" })).success).toBe(true);
    expect(parse(base("emergency", { address: "Main St 1" })).success).toBe(
      true,
    );
    expect(parse(base("emergency", { address: "x".repeat(201) })).success).toBe(
      false,
    );
  });
});

describe("faq", () => {
  it("requires a body (the answer)", () => {
    expect(parse(base("faq", {}, { body_md: "" })).success).toBe(false);
    expect(parse(base("faq", {}, { body_md: "  " })).success).toBe(false);
    expect(
      parse(base("faq", {}, { body_md: "Yes, pets are allowed." })).success,
    ).toBe(true);
  });
});

describe("formatSchedule", () => {
  const weekly = {
    freq: "weekly" as const,
    by_day: ["TU" as const, "FR" as const],
    times: ["19:00"],
  };

  it("formats weekly schedules in en and es", () => {
    expect(formatSchedule(weekly, "en")).toBe("Tue, Fri · 19:00");
    const es = formatSchedule(weekly, "es");
    expect(es).toContain("19:00");
    expect(es).toMatch(/mar/i);
    expect(es).toMatch(/vie/i);
  });

  it("formats daily schedules with the daily label", () => {
    expect(
      formatSchedule({ freq: "daily", times: ["08:00", "20:00"] }, "en"),
    ).toBe("Daily · 08:00, 20:00");
    expect(
      formatSchedule(
        { freq: "daily", times: ["08:00"] },
        "es",
        "Todos los días",
      ),
    ).toBe("Todos los días · 08:00");
  });
});

describe("KnowledgeItemInput typing", () => {
  it("exposes parsed data as a record", () => {
    const result = parse(base("rule", {}));
    if (result.success) {
      const input: KnowledgeItemInput = result.data;
      expect(input.data).toEqual({});
    }
  });
});
