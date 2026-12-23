import { beforeEach, describe, expect, it, vi } from "vitest";

import type { MatchedChunk } from "@/modules/ai/repo";
import type { AskEvent } from "@/modules/ai/ask-stream";

const mocks = vi.hoisted(() => ({
  env: {
    OPENAI_API_KEY: "sk-test" as string | undefined,
    OPENAI_CHAT_MODEL: undefined as string | undefined,
  },
  getOrCreateAiConversation: vi.fn(),
  insertMessage: vi.fn(),
  listRecentMessages: vi.fn(),
  matchKnowledgeChunks: vi.fn(),
  listChunkSourceRefs: vi.fn(),
  listAskMedia: vi.fn(),
  getAskLocation: vi.fn(),
  embedTexts: vi.fn(),
  classifyQuestion: vi.fn(),
  isSmalltalk: vi.fn(),
  streamWebAnswer: vi.fn(),
  getGuestSection: vi.fn(),
  buildGalleryItems: vi.fn(),
  stream: vi.fn(),
  captureException: vi.fn(),
  recordUnansweredQuestion: vi.fn(),
}));

vi.mock("@/lib/env", () => ({ env: mocks.env }));
vi.mock("@/lib/telemetry", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/modules/ai/repo", () => ({
  getOrCreateAiConversation: mocks.getOrCreateAiConversation,
  insertMessage: mocks.insertMessage,
  listRecentMessages: mocks.listRecentMessages,
  matchKnowledgeChunks: mocks.matchKnowledgeChunks,
  listChunkSourceRefs: mocks.listChunkSourceRefs,
  listAskMedia: mocks.listAskMedia,
  getAskLocation: mocks.getAskLocation,
}));
vi.mock("@/modules/ai/embeddings", () => ({ embedTexts: mocks.embedTexts }));
vi.mock("@/modules/ai/classify", () => ({
  classifyQuestion: mocks.classifyQuestion,
  isSmalltalk: mocks.isSmalltalk,
}));
vi.mock("@/modules/ai/web", () => ({
  streamWebAnswer: mocks.streamWebAnswer,
}));
vi.mock("@/modules/sections/repo", () => ({
  getGuestSection: mocks.getGuestSection,
}));
vi.mock("@/modules/media/service", () => ({
  buildGalleryItems: mocks.buildGalleryItems,
}));
vi.mock("@/modules/unanswered/service", () => ({
  recordUnansweredQuestion: mocks.recordUnansweredQuestion,
}));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => `t:${key}`),
}));
vi.mock("@sentry/nextjs", () => ({
  captureException: mocks.captureException,
}));
vi.mock("openai", () => ({
  default: vi.fn(function () {
    return { responses: { stream: mocks.stream } };
  }),
}));

import { askQuestion } from "@/modules/ai/ask";

const session = {
  sessionId: "s-1",
  stayId: "stay-1",
  propertyId: "prop-1",
  expiresAt: "2099-01-01T00:00:00Z",
  checkOut: "2099-01-01T00:00:00Z",
};

const baseInput = {
  session,
  slug: "casa-test",
  locale: "en" as const,
  question: "Where is the screwdriver?",
};

function chunk(partial: Partial<MatchedChunk>): MatchedChunk {
  return {
    chunkId: crypto.randomUUID(),
    sourceType: "item",
    sourceId: "item-1",
    chunkIndex: 0,
    content: "content",
    visibility: "public",
    score: 0.1,
    ...partial,
  };
}

function fakeStream(deltas: string[], parsed: unknown) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const delta of deltas) {
        yield { type: "response.output_text.delta", delta };
      }
    },
    finalResponse: async () => ({ output_parsed: parsed }),
  };
}

function collect() {
  const events: AskEvent[] = [];
  return { events, emit: (e: AskEvent) => events.push(e) };
}

const REFS = new Map([
  [
    "item:item-1",
    {
      sourceType: "item" as const,
      sourceId: "item-1",
      title: "Toolbox",
      sectionId: "sec-1",
      sectionName: "Kitchen",
    },
  ],
  [
    "media:media-1",
    {
      sourceType: "media" as const,
      sourceId: "media-1",
      title: "Drawer photo",
      sectionId: "sec-1",
      sectionName: "Kitchen",
    },
  ],
]);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.env.OPENAI_API_KEY = "sk-test";
  mocks.env.OPENAI_CHAT_MODEL = undefined;
  mocks.getOrCreateAiConversation.mockResolvedValue({ id: "conv-1" });
  mocks.insertMessage.mockResolvedValue("msg-1");
  mocks.listRecentMessages.mockResolvedValue([]);
  mocks.embedTexts.mockResolvedValue([[0.1, 0.2]]);
  mocks.getGuestSection.mockResolvedValue(null);
  mocks.listChunkSourceRefs.mockResolvedValue(REFS);
  mocks.listAskMedia.mockResolvedValue([]);
  mocks.buildGalleryItems.mockResolvedValue([]);
  mocks.getAskLocation.mockResolvedValue({
    city: "Lisboa",
    lat: 38.7223,
    lng: -9.1393,
    timezone: "Europe/Lisbon",
  });
  mocks.classifyQuestion.mockResolvedValue("property");
  mocks.isSmalltalk.mockReturnValue(false);
  mocks.streamWebAnswer.mockImplementation(
    async (input: unknown, onDelta: (text: string) => void) => {
      onDelta("Web answer.");
      return {
        answer: "Web answer.",
        citations: [{ title: "Tourism", url: "https://visit.com/a" }],
      };
    },
  );
  mocks.recordUnansweredQuestion.mockResolvedValue("u-1");
  mocks.matchKnowledgeChunks.mockResolvedValue([chunk({})]);
  mocks.stream.mockReturnValue(
    fakeStream(['{"answer":"In the drawer.","cit'], {
      answer: "In the drawer.",
      citations: [1],
      media: [],
      confidence: 0.9,
      needs_host: false,
    }),
  );
});

describe("askQuestion", () => {
  it("emits start, deltas and a final answer with mapped citations", async () => {
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);

    expect(events[0]).toEqual({ type: "start", conversationId: "conv-1" });
    const final = events[events.length - 1];
    expect(final).toMatchObject({
      type: "final",
      answer: "In the drawer.",
      confidence: 0.9,
      needsHost: false,
      mode: "ai",
    });
    expect((final as { citations: unknown[] }).citations).toEqual([
      {
        sourceType: "item",
        sourceId: "item-1",
        title: "Toolbox",
        href: "/casa-test/sections/sec-1",
      },
    ]);
    // Guest + assistant messages stored.
    expect(mocks.insertMessage).toHaveBeenCalledTimes(2);
    expect(mocks.insertMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ role: "assistant", confidence: 0.9 }),
    );
  });

  it("drops out-of-range citation and media indices", async () => {
    mocks.matchKnowledgeChunks.mockResolvedValue([
      chunk({ sourceId: "item-1" }),
      chunk({ sourceType: "media", sourceId: "media-1" }),
    ]);
    mocks.stream.mockReturnValue(
      fakeStream([], {
        answer: "A",
        citations: [1, 42, -1],
        media: [1, 99],
        confidence: 0.5,
        needs_host: false,
      }),
    );
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(final.citations).toHaveLength(1);
    expect(final.citations[0]).toMatchObject({ sourceId: "item-1" });
    // Index 1 is an item chunk — no media source is resolved.
    expect(mocks.listAskMedia).toHaveBeenCalledWith({
      propertyId: "prop-1",
      mediaIds: [],
    });
    expect(final.media).toEqual([]);
  });

  it("resolves media only from retrieved media chunks, capped at 3", async () => {
    mocks.matchKnowledgeChunks.mockResolvedValue([
      chunk({ sourceType: "media", sourceId: "media-1" }),
    ]);
    mocks.listAskMedia.mockResolvedValue([{ id: "media-1" }]);
    mocks.buildGalleryItems.mockResolvedValue([
      { kind: "image", id: "m1" },
      { kind: "image", id: "m2" },
      { kind: "image", id: "m3" },
      { kind: "image", id: "m4" },
    ]);
    mocks.stream.mockReturnValue(
      fakeStream([], {
        answer: "A",
        citations: [1],
        media: [1],
        confidence: 0.5,
        needs_host: false,
      }),
    );
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(mocks.listAskMedia).toHaveBeenCalledWith({
      propertyId: "prop-1",
      mediaIds: ["media-1"],
    });
    expect(final.media).toHaveLength(3);
  });

  it("emits a localized error and stores nothing on invalid output", async () => {
    mocks.stream.mockReturnValue(
      fakeStream([], { answer: "A", citations: "bad" }),
    );
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);
    const last = events[events.length - 1];
    expect(last).toEqual({ type: "error", message: "t:error" });
    expect(mocks.captureException).toHaveBeenCalled();
    // Only the guest message was stored.
    expect(mocks.insertMessage).toHaveBeenCalledTimes(1);
    expect(mocks.insertMessage).toHaveBeenCalledWith(
      expect.objectContaining({ role: "guest" }),
    );
  });

  it("rejects confidence outside 0–1 as invalid output", async () => {
    mocks.stream.mockReturnValue(
      fakeStream([], {
        answer: "A",
        citations: [],
        media: [],
        confidence: 1.4,
        needs_host: false,
      }),
    );
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);
    expect(events[events.length - 1]).toEqual({
      type: "error",
      message: "t:error",
    });
  });

  it("answers not-found in search mode when nothing was retrieved", async () => {
    mocks.env.OPENAI_API_KEY = "";
    mocks.matchKnowledgeChunks.mockResolvedValue([]);
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);
    expect(mocks.stream).not.toHaveBeenCalled();
    expect(mocks.streamWebAnswer).not.toHaveBeenCalled();
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(final).toMatchObject({
      type: "final",
      answer: "t:notFound",
      confidence: 0,
      needsHost: true,
      citations: [],
    });
  });

  it("runs search-only mode without an OpenAI key", async () => {
    mocks.env.OPENAI_API_KEY = "";
    mocks.matchKnowledgeChunks.mockResolvedValue([
      chunk({ sourceId: "item-1" }),
      chunk({ sourceId: "item-1", chunkIndex: 1 }),
      chunk({ sourceType: "media", sourceId: "media-1" }),
    ]);
    mocks.buildGalleryItems.mockResolvedValue([{ kind: "image", id: "m1" }]);
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);

    expect(mocks.embedTexts).not.toHaveBeenCalled();
    expect(mocks.stream).not.toHaveBeenCalled();
    expect(mocks.matchKnowledgeChunks).toHaveBeenCalledWith(
      expect.objectContaining({ queryEmbedding: null }),
    );
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(final.mode).toBe("search");
    expect(final.answer).toBe("t:searchIntro");
    expect(final.confidence).toBeNull();
    // Top 3 distinct sources: item-1 (deduped) + media-1 → 2 citations.
    expect(final.citations).toHaveLength(2);
    expect(final.media).toHaveLength(1);
  });

  it("prepends the section name to retrieval and scopes the prompt", async () => {
    mocks.getGuestSection.mockResolvedValue({ id: "sec-1", name: "Kitchen" });
    const { emit } = collect();
    await askQuestion({ ...baseInput, sectionId: "sec-1" }, emit);

    expect(mocks.matchKnowledgeChunks).toHaveBeenCalledWith(
      expect.objectContaining({
        query: "Kitchen Where is the screwdriver?",
      }),
    );
    const params = mocks.stream.mock.calls[0]![0] as {
      instructions: string;
      input: { role: string; content: string }[];
      tools?: unknown;
    };
    expect(params.instructions).toContain("The guest is looking at: Kitchen");
    expect(params.instructions).toContain("en");
    // Question travels in its own user message; context is delimited.
    const last = params.input[params.input.length - 1]!;
    expect(last).toEqual({
      role: "user",
      content: "Where is the screwdriver?",
    });
    expect(params.input[params.input.length - 2]!.content).toContain(
      "<guide-context>",
    );
    expect(params.tools).toBeUndefined();
  });

  it("ignores a section id from another property", async () => {
    mocks.getGuestSection.mockResolvedValue(null);
    const { emit } = collect();
    await askQuestion({ ...baseInput, sectionId: "sec-foreign" }, emit);
    expect(mocks.getGuestSection).toHaveBeenCalledWith("prop-1", "sec-foreign");
    expect(mocks.matchKnowledgeChunks).toHaveBeenCalledWith(
      expect.objectContaining({ query: "Where is the screwdriver?" }),
    );
    const params = mocks.stream.mock.calls[0]![0] as {
      instructions: string;
    };
    expect(params.instructions).not.toContain("looking at");
  });

  it("sends the current question exactly once in the model input", async () => {
    // The history is loaded before the guest message is stored, so the
    // current question must not appear both in history and as the final
    // user message.
    mocks.listRecentMessages.mockResolvedValue([
      { role: "guest", content: "Earlier question" },
      { role: "assistant", content: "Earlier answer" },
    ]);
    const { emit } = collect();
    await askQuestion(baseInput, emit);
    const params = mocks.stream.mock.calls[0]![0] as {
      input: { role: string; content: string }[];
    };
    const occurrences = params.input.filter(
      (m) => m.content === baseInput.question,
    );
    expect(occurrences).toHaveLength(1);
    expect(mocks.listRecentMessages).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: "conv-1" }),
    );
  });

  it("resolves photos from cited media chunks not listed in answer.media", async () => {
    mocks.matchKnowledgeChunks.mockResolvedValue([
      chunk({ sourceId: "item-1" }),
      chunk({ sourceType: "media", sourceId: "media-1" }),
    ]);
    mocks.listAskMedia.mockResolvedValue([{ id: "media-1" }]);
    mocks.buildGalleryItems.mockResolvedValue([{ kind: "image", id: "m1" }]);
    mocks.stream.mockReturnValue(
      fakeStream([], {
        answer: "A",
        citations: [2],
        media: [],
        confidence: 0.5,
        needs_host: false,
      }),
    );
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(mocks.listAskMedia).toHaveBeenCalledWith({
      propertyId: "prop-1",
      mediaIds: ["media-1"],
    });
    expect(final.media).toEqual([{ kind: "image", id: "m1" }]);
  });

  it("answers smalltalk with the canned reply, no retrieval and no model", async () => {
    mocks.isSmalltalk.mockReturnValue(true);
    const { events, emit } = collect();
    await askQuestion({ ...baseInput, question: "hi" }, emit);

    expect(mocks.matchKnowledgeChunks).not.toHaveBeenCalled();
    expect(mocks.stream).not.toHaveBeenCalled();
    expect(mocks.streamWebAnswer).not.toHaveBeenCalled();
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(final).toMatchObject({
      type: "final",
      answer: "t:smalltalk",
      mode: "smalltalk",
      confidence: null,
      needsHost: false,
      citations: [],
      media: [],
    });
    expect(mocks.insertMessage).toHaveBeenCalledTimes(2);
    expect(mocks.insertMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ role: "assistant", confidence: null }),
    );
  });

  it("treats search-mode smalltalk like any other question (no key)", async () => {
    mocks.env.OPENAI_API_KEY = "";
    const { events, emit } = collect();
    await askQuestion({ ...baseInput, question: "hi" }, emit);
    // Search mode keeps the #20 contract: guide results only.
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(final.mode).toBe("search");
    expect(mocks.classifyQuestion).not.toHaveBeenCalled();
  });

  it("routes general questions straight to the web answer", async () => {
    mocks.classifyQuestion.mockResolvedValue("general");
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);

    expect(mocks.stream).not.toHaveBeenCalled();
    expect(mocks.streamWebAnswer).toHaveBeenCalledWith(
      expect.objectContaining({
        question: baseInput.question,
        propertyFallback: false,
        location: expect.objectContaining({
          city: "Lisboa",
          lat: 38.72,
          lng: -9.14,
        }),
      }),
      expect.any(Function),
    );
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(final).toMatchObject({
      type: "final",
      answer: "Web answer.",
      mode: "web",
      confidence: null,
      needsHost: false,
      media: [],
    });
    expect(final.citations).toEqual([
      { sourceType: "web", title: "Tourism", url: "https://visit.com/a" },
    ]);
    expect(mocks.insertMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        role: "assistant",
        confidence: null,
        citations: [
          { sourceType: "web", title: "Tourism", url: "https://visit.com/a" },
        ],
      }),
    );
  });

  it("falls back to the web for property questions with no guide chunks", async () => {
    mocks.matchKnowledgeChunks.mockResolvedValue([]);
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);

    expect(mocks.stream).not.toHaveBeenCalled();
    expect(mocks.streamWebAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ propertyFallback: true }),
      expect.any(Function),
    );
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(final).toMatchObject({
      mode: "web",
      needsHost: true,
      confidence: null,
    });
    // No guide delta was emitted, so no reset is sent.
    expect(events.some((e) => e.type === "reset")).toBe(false);
  });

  it("resets the streamed guide answer and falls back to the web on low confidence without citations", async () => {
    mocks.stream.mockReturnValue(
      fakeStream(['{"answer":"Maybe try this.","citations":[],"media":[]'], {
        answer: "Maybe try this.",
        citations: [],
        media: [],
        confidence: 0.3,
        needs_host: false,
      }),
    );
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);

    const resetIndex = events.findIndex((e) => e.type === "reset");
    const finalIndex = events.findIndex((e) => e.type === "final");
    expect(resetIndex).toBeGreaterThan(-1);
    expect(resetIndex).toBeLessThan(finalIndex);
    expect(mocks.streamWebAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ propertyFallback: true }),
      expect.any(Function),
    );
    const final = events[finalIndex] as Extract<AskEvent, { type: "final" }>;
    expect(final).toMatchObject({ mode: "web", needsHost: true });
  });

  it("keeps a cited guide answer even at low confidence", async () => {
    mocks.stream.mockReturnValue(
      fakeStream([], {
        answer: "Cited answer.",
        citations: [1],
        media: [],
        confidence: 0.3,
        needs_host: false,
      }),
    );
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);
    expect(mocks.streamWebAnswer).not.toHaveBeenCalled();
    expect(events.some((e) => e.type === "reset")).toBe(false);
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(final.mode).toBe("ai");
  });

  it("emits a localized error when the web call fails", async () => {
    mocks.classifyQuestion.mockResolvedValue("general");
    mocks.streamWebAnswer.mockRejectedValue(new Error("web down"));
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);
    expect(events[events.length - 1]).toEqual({
      type: "error",
      message: "t:error",
    });
    expect(mocks.captureException).toHaveBeenCalled();
    // The guest question is kept; no assistant message is stored.
    expect(mocks.insertMessage).toHaveBeenCalledTimes(1);
    expect(mocks.insertMessage).toHaveBeenCalledWith(
      expect.objectContaining({ role: "guest" }),
    );
  });

  it("falls back to parsing the streamed buffer when output_parsed is missing", async () => {
    mocks.stream.mockReturnValue(
      fakeStream(
        [
          '{"answer":"Fallback works.","citations":[],"media":[],',
          '"confidence":0.7,"needs_host":false}',
        ],
        undefined,
      ),
    );
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(final).toMatchObject({
      type: "final",
      answer: "Fallback works.",
      confidence: 0.7,
    });
  });

  it("escalates a cited low-confidence answer and records the question", async () => {
    mocks.stream.mockReturnValue(
      fakeStream([], {
        answer: "Cited answer.",
        citations: [1],
        media: [],
        confidence: 0.3,
        needs_host: false,
      }),
    );
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(final).toMatchObject({ mode: "ai", needsHost: true });
    expect(mocks.recordUnansweredQuestion).toHaveBeenCalledWith({
      propertyId: "prop-1",
      stayId: "stay-1",
      question: baseInput.question,
      locale: "en",
    });
  });

  it("escalates when the model sets needs_host", async () => {
    mocks.stream.mockReturnValue(
      fakeStream([], {
        answer: "Cited answer.",
        citations: [1],
        media: [],
        confidence: 0.9,
        needs_host: true,
      }),
    );
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(final.needsHost).toBe(true);
    expect(mocks.recordUnansweredQuestion).toHaveBeenCalledTimes(1);
  });

  it("records a search-mode not-found answer", async () => {
    mocks.env.OPENAI_API_KEY = "";
    mocks.matchKnowledgeChunks.mockResolvedValue([]);
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(final.needsHost).toBe(true);
    expect(mocks.recordUnansweredQuestion).toHaveBeenCalledTimes(1);
  });

  it("records a property web fallback", async () => {
    mocks.matchKnowledgeChunks.mockResolvedValue([]);
    const { emit } = collect();
    await askQuestion(baseInput, emit);
    expect(mocks.streamWebAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ propertyFallback: true }),
      expect.any(Function),
    );
    expect(mocks.recordUnansweredQuestion).toHaveBeenCalledTimes(1);
  });

  it("does not record a local web fallback", async () => {
    mocks.classifyQuestion.mockResolvedValue("local");
    mocks.matchKnowledgeChunks.mockResolvedValue([]);
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);
    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(final.needsHost).toBe(false);
    expect(mocks.recordUnansweredQuestion).not.toHaveBeenCalled();
  });

  it("does not record a general web answer", async () => {
    mocks.classifyQuestion.mockResolvedValue("general");
    const { emit } = collect();
    await askQuestion(baseInput, emit);
    expect(mocks.recordUnansweredQuestion).not.toHaveBeenCalled();
  });

  it("does not record smalltalk, search results or a confident answer", async () => {
    // Smalltalk.
    mocks.isSmalltalk.mockReturnValue(true);
    let { emit } = collect();
    await askQuestion({ ...baseInput, question: "hi" }, emit);

    // Search-mode results.
    mocks.isSmalltalk.mockReturnValue(false);
    mocks.env.OPENAI_API_KEY = "";
    ({ emit } = collect());
    await askQuestion(baseInput, emit);

    // Confident AI answer (beforeEach's default stream).
    mocks.env.OPENAI_API_KEY = "sk-test";
    ({ emit } = collect());
    await askQuestion(baseInput, emit);

    expect(mocks.recordUnansweredQuestion).not.toHaveBeenCalled();
  });

  it("keeps the stream intact when recording fails", async () => {
    mocks.recordUnansweredQuestion.mockRejectedValue(new Error("db down"));
    const { events, emit } = collect();
    await askQuestion(baseInput, emit);

    const final = events[events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    // The default answer is confident, so use needs_host to escalate.
    expect(final.needsHost).toBe(false);
    expect(events.some((e) => e.type === "error")).toBe(false);

    mocks.stream.mockReturnValue(
      fakeStream([], {
        answer: "Cited answer.",
        citations: [1],
        media: [],
        confidence: 0.9,
        needs_host: true,
      }),
    );
    const second = collect();
    await askQuestion(baseInput, second.emit);
    const secondFinal = second.events[second.events.length - 1] as Extract<
      AskEvent,
      { type: "final" }
    >;
    expect(secondFinal.needsHost).toBe(true);
    expect(second.events.some((e) => e.type === "error")).toBe(false);
    expect(mocks.captureException).toHaveBeenCalled();
  });

  it("rejects a conversation id from another stay", async () => {
    mocks.getOrCreateAiConversation.mockResolvedValue({ id: "conv-new" });
    const { events, emit } = collect();
    await askQuestion({ ...baseInput, conversationId: "conv-foreign" }, emit);
    expect(mocks.getOrCreateAiConversation).toHaveBeenCalledWith({
      stayId: "stay-1",
      propertyId: "prop-1",
      conversationId: "conv-foreign",
    });
    expect(events[0]).toEqual({ type: "start", conversationId: "conv-new" });
  });
});
