import { describe, expect, it } from "vitest";

import {
  askAnswerCheckedSchema,
  askAnswerSchema,
  askRequestSchema,
} from "@/modules/ai/schema";

const SLUG = "casa-test";
const UUID = "11111111-1111-4111-8111-111111111111";

describe("askRequestSchema", () => {
  it("accepts a minimal question", () => {
    const parsed = askRequestSchema.parse({ slug: SLUG, question: "Where?" });
    expect(parsed.question).toBe("Where?");
    expect(parsed.conversationId).toBeUndefined();
    expect(parsed.sectionId).toBeUndefined();
  });

  it("trims the question and accepts optional ids", () => {
    const parsed = askRequestSchema.parse({
      slug: SLUG,
      question: "  Where is the screwdriver?  ",
      conversationId: UUID,
      sectionId: UUID,
    });
    expect(parsed.question).toBe("Where is the screwdriver?");
    expect(parsed.conversationId).toBe(UUID);
  });

  it("rejects empty, whitespace-only and over-long questions", () => {
    for (const question of ["", "   ", "x".repeat(501)]) {
      expect(askRequestSchema.safeParse({ slug: SLUG, question }).success).toBe(
        false,
      );
    }
    expect(
      askRequestSchema.safeParse({ slug: SLUG, question: "x".repeat(500) })
        .success,
    ).toBe(true);
  });

  it("rejects malformed uuids and a missing slug", () => {
    expect(
      askRequestSchema.safeParse({
        slug: SLUG,
        question: "q",
        conversationId: "nope",
      }).success,
    ).toBe(false);
    expect(
      askRequestSchema.safeParse({
        slug: SLUG,
        question: "q",
        sectionId: "also-nope",
      }).success,
    ).toBe(false);
    expect(askRequestSchema.safeParse({ question: "q" }).success).toBe(false);
  });
});

describe("askAnswerSchema", () => {
  const valid = {
    answer: "In the kitchen drawer.",
    citations: [1, 3],
    media: [2],
    confidence: 0.8,
    needs_host: false,
  };

  it("accepts a well-formed structured answer", () => {
    expect(askAnswerSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects non-integer indices and missing fields", () => {
    expect(
      askAnswerSchema.safeParse({ ...valid, citations: [1.5] }).success,
    ).toBe(false);
    expect(
      askAnswerSchema.safeParse({ ...valid, answer: undefined }).success,
    ).toBe(false);
    expect(
      askAnswerSchema.safeParse({ ...valid, needs_host: "yes" }).success,
    ).toBe(false);
  });

  it("enforces the 0–1 confidence range only in the checked schema", () => {
    // The format schema keeps a plain number (the zod text-format helper
    // rejects min/max); range is enforced after parsing.
    expect(
      askAnswerSchema.safeParse({ ...valid, confidence: 1.5 }).success,
    ).toBe(true);
    expect(
      askAnswerCheckedSchema.safeParse({ ...valid, confidence: 1.5 }).success,
    ).toBe(false);
    expect(
      askAnswerCheckedSchema.safeParse({ ...valid, confidence: -0.1 }).success,
    ).toBe(false);
    expect(
      askAnswerCheckedSchema.safeParse({ ...valid, confidence: 0 }).success,
    ).toBe(true);
  });
});
