import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  parse: vi.fn(),
  env: {
    OPENAI_API_KEY: undefined as string | undefined,
    OPENAI_CHAT_MODEL: undefined as string | undefined,
    OPENAI_VISION_MODEL: undefined as string | undefined,
  },
}));

vi.mock("@/lib/env", () => ({ env: mocks.env }));

vi.mock("openai", () => ({
  default: vi.fn(function () {
    return { responses: { parse: mocks.parse } };
  }),
}));

import { describeMedia, visionModel } from "@/modules/ai/vision";

const baseInput = {
  imageDataUrl: "data:image/webp;base64,AAA",
  sectionName: "Kitchen",
  sectionKind: "inside" as const,
  locale: "es",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.env.OPENAI_API_KEY = "sk-test";
  mocks.env.OPENAI_CHAT_MODEL = undefined;
  mocks.env.OPENAI_VISION_MODEL = undefined;
  mocks.parse.mockResolvedValue({
    output_parsed: {
      caption: "Una cocina",
      tags: ["cocina"],
      visibleItems: ["horno"],
    },
  });
});

describe("describeMedia", () => {
  it("returns null when OPENAI_API_KEY is not set", async () => {
    mocks.env.OPENAI_API_KEY = undefined;
    expect(await describeMedia(baseInput)).toBeNull();
    expect(mocks.parse).not.toHaveBeenCalled();
  });

  it("sends the image and section context with the fallback model", async () => {
    await describeMedia(baseInput);
    const params = mocks.parse.mock.calls[0]![0] as {
      model: string;
      instructions: string;
      input: { content: unknown[] }[];
    };
    expect(params.model).toBe("gpt-5-mini");
    expect(params.instructions).toContain("es");
    const content = params.input[0]!.content;
    expect(content).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "input_text",
          text: expect.stringContaining("Kitchen"),
        }),
        expect.objectContaining({
          type: "input_image",
          image_url: "data:image/webp;base64,AAA",
          detail: "auto",
        }),
      ]),
    );
  });

  it("prefers OPENAI_VISION_MODEL over OPENAI_CHAT_MODEL", async () => {
    mocks.env.OPENAI_CHAT_MODEL = "chat-model";
    mocks.env.OPENAI_VISION_MODEL = "vision-model";
    expect(visionModel()).toBe("vision-model");
    await describeMedia(baseInput);
    expect((mocks.parse.mock.calls[0]![0] as { model: string }).model).toBe(
      "vision-model",
    );
    mocks.env.OPENAI_VISION_MODEL = undefined;
    expect(visionModel()).toBe("chat-model");
  });

  it("treats empty-string model env vars as unset", async () => {
    mocks.env.OPENAI_VISION_MODEL = "";
    mocks.env.OPENAI_CHAT_MODEL = "chat-model";
    expect(visionModel()).toBe("chat-model");
    mocks.env.OPENAI_CHAT_MODEL = "";
    expect(visionModel()).toBe("gpt-5-mini");
  });

  it("rejects a response that breaks the schema", async () => {
    mocks.parse.mockResolvedValue({
      output_parsed: { caption: "x".repeat(300), tags: [], visibleItems: [] },
    });
    await expect(describeMedia(baseInput)).rejects.toThrow(/schema/);
    mocks.parse.mockResolvedValue({
      output_parsed: { caption: null, tags: "nope" },
    });
    await expect(describeMedia(baseInput)).rejects.toThrow(/schema/);
  });
});
