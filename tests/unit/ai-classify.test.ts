import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  env: {
    OPENAI_API_KEY: "sk-test" as string | undefined,
    OPENAI_CLASSIFIER_MODEL: undefined as string | undefined,
  },
  parse: vi.fn(),
}));

vi.mock("@/lib/env", () => ({ env: mocks.env }));
vi.mock("openai", () => ({
  default: vi.fn(function () {
    return { responses: { parse: mocks.parse } };
  }),
}));

import { classifyQuestion, isSmalltalk } from "@/modules/ai/classify";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.env.OPENAI_API_KEY = "sk-test";
  mocks.env.OPENAI_CLASSIFIER_MODEL = undefined;
  mocks.parse.mockResolvedValue({ output_parsed: { category: "local" } });
});

describe("isSmalltalk", () => {
  it("matches whole-message greetings and thanks across locales", () => {
    for (const phrase of [
      "Hello",
      "hi!",
      "hola",
      "gracias",
      "merci beaucoup",
      "Guten Tag",
      "obrigada",
      "Buongiorno",
      "thank you",
    ]) {
      expect(isSmalltalk(phrase), phrase).toBe(true);
    }
  });

  it("strips diacritics before matching", () => {
    expect(isSmalltalk("gràcias")).toBe(true);
    expect(isSmalltalk("adiós")).toBe(true);
    expect(isSmalltalk("olá")).toBe(true);
  });

  it("rejects messages that contain a real question", () => {
    expect(isSmalltalk("hi, where is the iron?")).toBe(false);
    expect(isSmalltalk("thanks, what time is checkout?")).toBe(false);
    expect(isSmalltalk("")).toBe(false);
  });
});

describe("classifyQuestion", () => {
  it("returns the parsed category", async () => {
    await expect(
      classifyQuestion({ question: "q", history: [] }),
    ).resolves.toBe("local");
  });

  it("uses gpt-5-nano by default with minimal effort and a timeout signal", async () => {
    await classifyQuestion({ question: "q", history: [] });
    const [params, options] = mocks.parse.mock.calls[0]! as [
      { model: string; reasoning?: { effort: string } },
      { signal?: unknown },
    ];
    expect(params.model).toBe("gpt-5-nano");
    expect(params.reasoning).toEqual({ effort: "minimal" });
    expect(options?.signal).toBeInstanceOf(AbortSignal);
  });

  it("honours OPENAI_CLASSIFIER_MODEL", async () => {
    mocks.env.OPENAI_CLASSIFIER_MODEL = "gpt-5-mini";
    await classifyQuestion({ question: "q", history: [] });
    const params = mocks.parse.mock.calls[0]![0] as { model: string };
    expect(params.model).toBe("gpt-5-mini");
  });

  it("sends only the last two history messages plus the question", async () => {
    await classifyQuestion({
      question: "q",
      history: [
        { role: "guest", content: "one" },
        { role: "assistant", content: "two" },
        { role: "guest", content: "three" },
      ],
    });
    const params = mocks.parse.mock.calls[0]![0] as {
      input: { role: string; content: string }[];
    };
    expect(params.input).toEqual([
      { role: "assistant", content: "two" },
      { role: "user", content: "three" },
      { role: "user", content: "q" },
    ]);
  });

  it("falls back to property on invalid output", async () => {
    mocks.parse.mockResolvedValue({ output_parsed: { category: "nope" } });
    await expect(
      classifyQuestion({ question: "q", history: [] }),
    ).resolves.toBe("property");
  });

  it("falls back to property when the call fails or times out", async () => {
    mocks.parse.mockRejectedValue(new Error("aborted"));
    await expect(
      classifyQuestion({ question: "q", history: [] }),
    ).resolves.toBe("property");
  });

  it("returns property without a call when no key is configured", async () => {
    mocks.env.OPENAI_API_KEY = "";
    await expect(
      classifyQuestion({ question: "q", history: [] }),
    ).resolves.toBe("property");
    expect(mocks.parse).not.toHaveBeenCalled();
  });
});
