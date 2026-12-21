import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  env: {
    OPENAI_API_KEY: undefined as string | undefined,
    OPENAI_EMBEDDING_MODEL: undefined as string | undefined,
  },
}));

vi.mock("@/lib/env", () => ({ env: mocks.env }));

vi.mock("openai", () => ({
  default: vi.fn(function () {
    return { embeddings: { create: mocks.create } };
  }),
}));

import { embedTexts } from "@/modules/ai/embeddings";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.env.OPENAI_API_KEY = "sk-test";
  mocks.env.OPENAI_EMBEDDING_MODEL = undefined;
  mocks.create.mockResolvedValue({
    data: [
      { index: 1, embedding: [0.2, 0.2] },
      { index: 0, embedding: [0.1, 0.1] },
    ],
  });
});

describe("embedTexts", () => {
  it("returns null when OPENAI_API_KEY is not set", async () => {
    mocks.env.OPENAI_API_KEY = undefined;
    expect(await embedTexts(["hello"])).toBeNull();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("returns [] for empty input without a call", async () => {
    expect(await embedTexts([])).toEqual([]);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("uses text-embedding-3-small with 1536 dimensions by default", async () => {
    await embedTexts(["a", "b"]);
    expect(mocks.create).toHaveBeenCalledWith({
      model: "text-embedding-3-small",
      dimensions: 1536,
      input: ["a", "b"],
    });
  });

  it("honours OPENAI_EMBEDDING_MODEL", async () => {
    mocks.env.OPENAI_EMBEDDING_MODEL = "text-embedding-3-large";
    await embedTexts(["a"]);
    expect((mocks.create.mock.calls[0]![0] as { model: string }).model).toBe(
      "text-embedding-3-large",
    );
  });

  it("returns embeddings ordered by index", async () => {
    expect(await embedTexts(["a", "b"])).toEqual([
      [0.1, 0.1],
      [0.2, 0.2],
    ]);
  });
});
