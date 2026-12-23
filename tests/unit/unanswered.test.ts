import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findOpenDuplicate: vi.fn(),
  insertUnanswered: vi.fn(),
  warn: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock("@/modules/unanswered/repo", () => ({
  findOpenDuplicate: mocks.findOpenDuplicate,
  insertUnanswered: mocks.insertUnanswered,
}));
vi.mock("@/lib/telemetry", () => ({
  logger: { info: vi.fn(), warn: mocks.warn, error: vi.fn() },
}));
vi.mock("@sentry/nextjs", () => ({
  captureMessage: mocks.captureMessage,
}));

import { inngest } from "@/lib/inngest/client";
import {
  normalizeQuestion,
  recordUnansweredQuestion,
} from "@/modules/unanswered/service";

const input = {
  propertyId: "prop-1",
  stayId: "stay-1",
  question: "  Where  is the   Fusebox? ",
  locale: "en" as const,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["x"] } as never);
  mocks.findOpenDuplicate.mockResolvedValue(null);
  mocks.insertUnanswered.mockResolvedValue("u-1");
});

describe("normalizeQuestion", () => {
  it("trims, lowercases and collapses whitespace", () => {
    expect(normalizeQuestion("  Where  is\nthe   Fusebox? ")).toBe(
      "where is the fusebox?",
    );
  });
});

describe("recordUnansweredQuestion", () => {
  it("inserts and sends one ids-only event for a new question", async () => {
    const id = await recordUnansweredQuestion(input);

    expect(mocks.findOpenDuplicate).toHaveBeenCalledWith({
      propertyId: "prop-1",
      stayId: "stay-1",
      normalized: "where is the fusebox?",
    });
    expect(mocks.insertUnanswered).toHaveBeenCalledWith(
      expect.objectContaining({
        propertyId: "prop-1",
        stayId: "stay-1",
        locale: "en",
      }),
    );
    expect(inngest.send).toHaveBeenCalledTimes(1);
    expect(inngest.send).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "question.unanswered",
        id: "question.unanswered-u-1",
        data: {
          unansweredId: "u-1",
          propertyId: "prop-1",
          stayId: "stay-1",
        },
      }),
    );
    expect(id).toBe("u-1");
  });

  it("skips insert and send when an open duplicate exists", async () => {
    mocks.findOpenDuplicate.mockResolvedValue("u-existing");
    const id = await recordUnansweredQuestion(input);

    expect(id).toBeNull();
    expect(mocks.insertUnanswered).not.toHaveBeenCalled();
    expect(inngest.send).not.toHaveBeenCalled();
  });

  it("warns with ids only and does not throw when the send fails", async () => {
    vi.spyOn(inngest, "send").mockRejectedValue(new Error("inngest down"));
    const id = await recordUnansweredQuestion(input);

    expect(id).toBe("u-1");
    expect(mocks.warn).toHaveBeenCalledWith(
      "question.unanswered send failed",
      expect.objectContaining({ unansweredId: "u-1" }),
    );
    expect(JSON.stringify(mocks.warn.mock.calls)).not.toContain(
      input.question.trim(),
    );
    expect(JSON.stringify(mocks.warn.mock.calls)).not.toContain("Fusebox");
    expect(mocks.captureMessage).toHaveBeenCalledWith(
      "question.unanswered send failed",
      expect.objectContaining({
        level: "warning",
        extra: expect.objectContaining({ unansweredId: "u-1" }),
      }),
    );
    expect(JSON.stringify(mocks.captureMessage.mock.calls)).not.toContain(
      "Fusebox",
    );
  });
});
