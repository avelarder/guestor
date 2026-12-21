import { describe, expect, it } from "vitest";

import { encodeAskEvent, extractPartialAnswer } from "@/modules/ai/ask-stream";

describe("extractPartialAnswer", () => {
  it("returns null before the answer value starts", () => {
    expect(extractPartialAnswer("")).toBeNull();
    expect(extractPartialAnswer('{"ans')).toBeNull();
    expect(extractPartialAnswer('{"answer"')).toBeNull();
    expect(extractPartialAnswer('{"answer":')).toBeNull();
    expect(extractPartialAnswer('{"answer": ')).toBeNull();
  });

  it("reads the partial string value", () => {
    expect(extractPartialAnswer('{"answer":"Hel')).toBe("Hel");
    expect(extractPartialAnswer('{"answer": "The scre')).toBe("The scre");
  });

  it("decodes escapes", () => {
    expect(extractPartialAnswer('{"answer":"a\\"b')).toBe('a"b');
    expect(extractPartialAnswer('{"answer":"a\\nb')).toBe("a\nb");
    expect(extractPartialAnswer('{"answer":"caf\\u00e9')).toBe("café");
  });

  it("drops a trailing partial escape", () => {
    expect(extractPartialAnswer('{"answer":"abc\\')).toBe("abc");
    expect(extractPartialAnswer('{"answer":"abc\\u0')).toBe("abc");
    expect(extractPartialAnswer('{"answer":"abc\\u00f')).toBe("abc");
  });

  it("keeps a completed escaped backslash", () => {
    expect(extractPartialAnswer('{"answer":"a\\\\')).toBe("a\\");
  });

  it("reads the finished string", () => {
    expect(
      extractPartialAnswer(
        '{"answer":"Done.","citations":[],"media":[],"confidence":0.9,"needs_host":false}',
      ),
    ).toBe("Done.");
  });

  it("ignores later keys once the string closed", () => {
    expect(extractPartialAnswer('{"answer":"Yes","citations":[1')).toBe("Yes");
  });
});

describe("encodeAskEvent", () => {
  it("writes one JSON object per line", () => {
    const line = encodeAskEvent({ type: "delta", text: "hi" });
    expect(line.endsWith("\n")).toBe(true);
    expect(JSON.parse(line)).toEqual({ type: "delta", text: "hi" });
  });

  it("encodes reset and web-citation events", () => {
    expect(JSON.parse(encodeAskEvent({ type: "reset" }))).toEqual({
      type: "reset",
    });
    expect(
      JSON.parse(
        encodeAskEvent({
          type: "final",
          answer: "a",
          citations: [{ sourceType: "web", title: "T", url: "https://x.test" }],
          media: [],
          confidence: null,
          needsHost: false,
          mode: "web",
        }),
      ).mode,
    ).toBe("web");
  });
});
