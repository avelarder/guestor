import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getGuestSession: vi.fn(),
  limit: vi.fn(),
  getLocale: vi.fn(async () => "en"),
  getTranslations: vi.fn(async () => (key: string) => `t:${key}`),
  askQuestion: vi.fn(),
  captureException: vi.fn(),
  startSpan: vi.fn(async (_opts: unknown, fn: () => unknown) => fn()),
}));

vi.mock("@/lib/auth", () => ({
  getGuestSession: mocks.getGuestSession,
}));
vi.mock("@/lib/rate-limit", () => ({
  createRateLimiter: vi.fn(() => ({ limit: mocks.limit })),
}));
vi.mock("next-intl/server", () => ({
  getLocale: mocks.getLocale,
  getTranslations: mocks.getTranslations,
}));
vi.mock("@/modules/ai/ask", () => ({
  askQuestion: mocks.askQuestion,
}));
vi.mock("@sentry/nextjs", () => ({
  captureException: mocks.captureException,
  startSpan: mocks.startSpan,
}));

import { POST } from "@/app/api/ask/route";

const session = {
  sessionId: "s-1",
  stayId: "stay-1",
  propertyId: "prop-1",
  expiresAt: "2099-01-01T00:00:00Z",
  checkOut: "2099-01-01T00:00:00Z",
};

function request(body: unknown, origin?: string) {
  const headers = new Headers({ "content-type": "application/json" });
  if (origin) headers.set("origin", origin);
  return new NextRequest("http://localhost:3000/api/ask", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const BODY = { slug: "casa-test", question: "Where is the screwdriver?" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getGuestSession.mockResolvedValue(session);
  mocks.limit.mockResolvedValue({
    success: true,
    remaining: 19,
    reset: Date.now() + 600_000,
  });
  mocks.askQuestion.mockImplementation(async (_input, emit) => {
    emit({ type: "start", conversationId: "conv-1" });
    emit({ type: "delta", text: "In the " });
    emit({ type: "delta", text: "drawer." });
    emit({
      type: "final",
      answer: "In the drawer.",
      citations: [],
      media: [],
      confidence: 0.9,
      needsHost: false,
      mode: "ai",
    });
  });
});

async function readNdjson(response: Response) {
  const text = await response.text();
  return text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
}

describe("POST /api/ask", () => {
  it("rejects a cross-origin Origin with 403", async () => {
    const response = await POST(request(BODY, "https://evil.example.com"));
    expect(response.status).toBe(403);
    expect(mocks.getGuestSession).not.toHaveBeenCalled();
  });

  it("returns 400 for a malformed body", async () => {
    for (const body of [
      null,
      {},
      { slug: "casa-test" },
      { slug: "casa-test", question: "" },
      { slug: "casa-test", question: "   " },
      { slug: "casa-test", question: "x".repeat(501) },
      { slug: "casa-test", question: "q", conversationId: "nope" },
      "not json",
    ]) {
      const response = await POST(request(body));
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: "invalid_format",
      });
    }
    expect(mocks.getGuestSession).not.toHaveBeenCalled();
  });

  it("returns 401 without a session and runs no retrieval", async () => {
    mocks.getGuestSession.mockResolvedValue(null);
    const response = await POST(request(BODY));
    expect(response.status).toBe(401);
    expect(mocks.askQuestion).not.toHaveBeenCalled();
    expect(mocks.limit).not.toHaveBeenCalled();
  });

  it("returns 429 with a localized message when rate limited", async () => {
    mocks.limit.mockResolvedValue({
      success: false,
      remaining: 0,
      reset: Date.now() + 120_000,
    });
    const response = await POST(request(BODY));
    expect(response.status).toBe(429);
    const json = await response.json();
    expect(json.error).toBe("rate_limited");
    expect(json.message).toBe("t:rateLimited");
    expect(response.headers.get("retry-after")).not.toBeNull();
    expect(mocks.askQuestion).not.toHaveBeenCalled();
    expect(mocks.limit).toHaveBeenCalledWith("s-1");
  });

  it("streams NDJSON events in start → delta → final order", async () => {
    const response = await POST(request(BODY));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain(
      "application/x-ndjson",
    );
    const events = await readNdjson(response);
    expect(events.map((e) => e.type)).toEqual([
      "start",
      "delta",
      "delta",
      "final",
    ]);
    expect(events[3].answer).toBe("In the drawer.");
    expect(mocks.askQuestion).toHaveBeenCalledWith(
      expect.objectContaining({
        session,
        slug: "casa-test",
        question: "Where is the screwdriver?",
      }),
      expect.any(Function),
    );
  });

  it("emits an error event when the service throws", async () => {
    mocks.askQuestion.mockRejectedValue(new Error("boom"));
    const response = await POST(request(BODY));
    const events = await readNdjson(response);
    expect(events[events.length - 1]).toEqual({
      type: "error",
      message: "t:error",
    });
    expect(mocks.captureException).toHaveBeenCalled();
  });
});
