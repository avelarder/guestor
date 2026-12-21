import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  env: {
    OPENAI_API_KEY: "sk-test" as string | undefined,
    OPENAI_CHAT_MODEL: undefined as string | undefined,
  },
  stream: vi.fn(),
}));

vi.mock("@/lib/env", () => ({ env: mocks.env }));
vi.mock("openai", () => ({
  default: vi.fn(function () {
    return { responses: { stream: mocks.stream } };
  }),
}));

import { streamWebAnswer } from "@/modules/ai/web";

const location = {
  city: "Lisboa",
  lat: 38.72,
  lng: -9.14,
  timezone: "Europe/Lisbon",
};

function webCitation(title: string, url: string) {
  return {
    type: "url_citation" as const,
    title,
    url,
    start_index: 0,
    end_index: 1,
  };
}

function fakeStream(deltas: string[], output: unknown[]) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const delta of deltas) {
        yield { type: "response.output_text.delta", delta };
      }
    },
    finalResponse: async () => ({ output }),
  };
}

function messageWith(annotations: unknown[]) {
  return {
    type: "message",
    content: [{ type: "output_text", annotations }],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.env.OPENAI_API_KEY = "sk-test";
  mocks.env.OPENAI_CHAT_MODEL = undefined;
  mocks.stream.mockReturnValue(
    fakeStream(
      ["Hello ", "world."],
      [
        { type: "web_search_call" },
        messageWith([
          webCitation("Tourism", "https://visit.com/a"),
          webCitation("Tourism dup", "https://visit.com/a"),
          webCitation("Bad scheme", "javascript:alert(1)"),
        ]),
      ],
    ),
  );
});

describe("streamWebAnswer", () => {
  it("streams deltas and returns the accumulated answer", async () => {
    const deltas: string[] = [];
    const result = await streamWebAnswer(
      {
        question: "What is the weather?",
        locale: "en",
        location,
        propertyFallback: false,
      },
      (text) => deltas.push(text),
    );
    expect(deltas).toEqual(["Hello ", "world."]);
    expect(result.answer).toBe("Hello world.");
  });

  it("collects url_citation annotations, deduped, http(s) only", async () => {
    const result = await streamWebAnswer(
      {
        question: "q",
        locale: "en",
        location,
        propertyFallback: false,
      },
      () => {},
    );
    expect(result.citations).toEqual([
      { title: "Tourism", url: "https://visit.com/a" },
    ]);
  });

  it("caps web citations at 5", async () => {
    const annotations = Array.from({ length: 8 }, (_, i) =>
      webCitation(`S${i}`, `https://s${i}.example.com`),
    );
    mocks.stream.mockReturnValue(fakeStream(["a"], [messageWith(annotations)]));
    const result = await streamWebAnswer(
      {
        question: "q",
        locale: "en",
        location,
        propertyFallback: false,
      },
      () => {},
    );
    expect(result.citations).toHaveLength(5);
  });

  it("uses the web_search tool with approximate location and low effort", async () => {
    await streamWebAnswer(
      {
        question: "q",
        locale: "en",
        location,
        propertyFallback: false,
      },
      () => {},
    );
    const params = mocks.stream.mock.calls[0]![0] as {
      model: string;
      instructions: string;
      tools: {
        type: string;
        user_location: { type: string; city?: string; timezone: string };
      }[];
      reasoning?: { effort: string };
    };
    expect(params.model).toBe("gpt-5-mini");
    expect(params.reasoning).toEqual({ effort: "low" });
    expect(params.tools[0]).toMatchObject({
      type: "web_search",
      user_location: {
        type: "approximate",
        city: "Lisboa",
        timezone: "Europe/Lisbon",
      },
    });
    expect(params.instructions).toContain("Lisboa");
    expect(params.instructions).toContain("38.72");
  });

  it("omits city from user_location when it is null", async () => {
    await streamWebAnswer(
      {
        question: "q",
        locale: "en",
        location: { ...location, city: null },
        propertyFallback: false,
      },
      () => {},
    );
    const params = mocks.stream.mock.calls[0]![0] as {
      tools: { user_location: Record<string, unknown> }[];
    };
    expect(params.tools[0]!.user_location).toEqual({
      type: "approximate",
      timezone: "Europe/Lisbon",
    });
  });

  it("never mentions property facts in the property-fallback instructions", async () => {
    await streamWebAnswer(
      {
        question: "q",
        locale: "en",
        location,
        propertyFallback: true,
      },
      () => {},
    );
    const params = mocks.stream.mock.calls[0]![0] as { instructions: string };
    expect(params.instructions).toContain("Never state facts");
  });
});
