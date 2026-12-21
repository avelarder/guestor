import { describe, expect, it } from "vitest";

import { knowledgeItemInputSchema } from "@/modules/knowledge/schema";
import { buildTemplate } from "@/modules/knowledge/templates";
import { parseWizardState } from "@/modules/onboarding/schema";
import {
  applicableSteps,
  firstPendingStep,
  markSkipped,
  markStepDone,
  nextStep,
} from "@/modules/onboarding/service";
import {
  buildWifiQrPayload,
  renderWifiQrSvg,
} from "@/modules/onboarding/wifi-qr";

import en from "../../messages/en.json";

const t = (key: string): string => {
  const value = key
    .split(".")
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown>)[part],
      en.knowledgeTemplates,
    );
  return typeof value === "string" ? value : key;
};

describe("buildWifiQrPayload", () => {
  it("builds a WPA payload", () => {
    expect(buildWifiQrPayload("MyNet", "s3cret")).toBe(
      "WIFI:T:WPA;S:MyNet;P:s3cret;;",
    );
  });

  it("uses nopass for an open network", () => {
    expect(buildWifiQrPayload("OpenNet", null)).toBe(
      "WIFI:T:nopass;S:OpenNet;;",
    );
    expect(buildWifiQrPayload("OpenNet", "")).toBe("WIFI:T:nopass;S:OpenNet;;");
  });

  it('escapes \\ ; , : and " in SSID and password', () => {
    expect(buildWifiQrPayload('a\\b;c,d:e"f', 'p\\;,:\"')).toBe(
      'WIFI:T:WPA;S:a\\\\b\\;c\\,d\\:e\\"f;P:p\\\\\\;\\,\\:\\";;',
    );
  });
});

describe("renderWifiQrSvg", () => {
  it("returns an svg string", async () => {
    const svg = await renderWifiQrSvg(buildWifiQrPayload("MyNet", "s3cret"));
    expect(svg.startsWith("<svg")).toBe(true);
  });
});

describe("parseWizardState", () => {
  it("parses a valid state", () => {
    const state = parseWizardState({
      v: 1,
      done: ["wifi"],
      skippedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(state.done).toEqual(["wifi"]);
    expect(state.skippedAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it.each([
    null,
    undefined,
    "garbage",
    { v: 2, done: [] },
    { v: 1, done: "wifi" },
    { v: 1, done: ["bogus"] },
    42,
  ])("treats invalid input as empty: %p", (input) => {
    expect(parseWizardState(input)).toEqual({ v: 1, done: [] });
  });
});

describe("applicableSteps", () => {
  it("always includes essentials last", () => {
    expect(applicableSteps({ hasWifi: false, hasRules: false })).toEqual([
      "essentials",
    ]);
    expect(applicableSteps({ hasWifi: true, hasRules: true })).toEqual([
      "wifi",
      "rules",
      "essentials",
    ]);
    expect(applicableSteps({ hasWifi: true, hasRules: false })).toEqual([
      "wifi",
      "essentials",
    ]);
    expect(applicableSteps({ hasWifi: false, hasRules: true })).toEqual([
      "rules",
      "essentials",
    ]);
  });
});

describe("firstPendingStep", () => {
  const steps = applicableSteps({ hasWifi: true, hasRules: true });

  it("returns the first step not done", () => {
    expect(firstPendingStep(steps, { v: 1, done: [] })).toBe("wifi");
    expect(firstPendingStep(steps, { v: 1, done: ["wifi"] })).toBe("rules");
  });

  it("falls back to the first step when all are done", () => {
    expect(
      firstPendingStep(steps, {
        v: 1,
        done: ["wifi", "rules", "essentials"],
      }),
    ).toBe("wifi");
  });
});

describe("nextStep", () => {
  const steps = applicableSteps({ hasWifi: true, hasRules: true });

  it("returns the following step or null at the end", () => {
    expect(nextStep(steps, "wifi")).toBe("rules");
    expect(nextStep(steps, "rules")).toBe("essentials");
    expect(nextStep(steps, "essentials")).toBeNull();
  });

  it("returns null for a step that is not applicable", () => {
    expect(nextStep(["essentials"], "wifi")).toBeNull();
  });
});

describe("markStepDone", () => {
  const steps = applicableSteps({ hasWifi: true, hasRules: true });
  const now = new Date("2026-02-01T12:00:00.000Z");

  it("records the step and sets rulesAcknowledgedAt for rules", () => {
    const state = markStepDone({ v: 1, done: ["wifi"] }, "rules", steps, now);
    expect(state.done).toEqual(["wifi", "rules"]);
    expect(state.rulesAcknowledgedAt).toBe(now.toISOString());
    expect(state.completedAt).toBeUndefined();
  });

  it("does not set rulesAcknowledgedAt for other steps", () => {
    const state = markStepDone({ v: 1, done: [] }, "wifi", steps, now);
    expect(state.rulesAcknowledgedAt).toBeUndefined();
  });

  it("sets completedAt when every applicable step is done", () => {
    const state = markStepDone(
      { v: 1, done: ["wifi", "rules"] },
      "essentials",
      steps,
      now,
    );
    expect(state.completedAt).toBe(now.toISOString());
  });

  it("is idempotent for an already-done step", () => {
    const state = markStepDone({ v: 1, done: ["wifi"] }, "wifi", steps, now);
    expect(state.done).toEqual(["wifi"]);
  });
});

describe("markSkipped", () => {
  it("sets skippedAt once", () => {
    const now = new Date("2026-02-01T12:00:00.000Z");
    const state = markSkipped({ v: 1, done: ["wifi"] }, now);
    expect(state.skippedAt).toBe(now.toISOString());
    const again = markSkipped(state, new Date("2026-02-02T12:00:00.000Z"));
    expect(again.skippedAt).toBe(now.toISOString());
  });
});

describe("checkin_essential flag", () => {
  it("knowledgeItemInputSchema defaults checkin_essential to false", () => {
    const parsed = knowledgeItemInputSchema.safeParse({
      type: "rule",
      title: "Quiet hours",
      body_md: "No noise after 22:00.",
      visibility: "public",
      data: {},
      schedule: null,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.checkin_essential).toBe(false);
    }
  });

  it("templates flag heating and check-out items", () => {
    for (const pack of ["house", "apartment"] as const) {
      const built = buildTemplate(pack, t);
      const heating = built.items.filter(
        (item) => item.type === "appliance" && item.checkin_essential,
      );
      expect(heating.length).toBe(1);
      const checkout = built.items.find((item) =>
        item.title.toLowerCase().includes("check"),
      );
      expect(checkout?.checkin_essential).toBe(true);
      // Nothing else is flagged.
      expect(built.items.filter((item) => item.checkin_essential).length).toBe(
        2,
      );
    }
  });
});
