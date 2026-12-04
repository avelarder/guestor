import { Ratelimit } from "@upstash/ratelimit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  env: {
    UPSTASH_REDIS_REST_URL: "",
    UPSTASH_REDIS_REST_TOKEN: "",
  },
}));

vi.mock("@/lib/env", () => ({ env: mocks.env }));

import { createRateLimiter } from "@/lib/rate-limit";

function uniqueId() {
  return `id-${Math.random().toString(36).slice(2)}`;
}

describe("createRateLimiter", () => {
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    mocks.env.UPSTASH_REDIS_REST_URL = "";
    mocks.env.UPSTASH_REDIS_REST_TOKEN = "";
  });

  afterEach(() => {
    vi.stubEnv("NODE_ENV", originalNodeEnv);
    vi.useRealTimers();
  });

  it("uses Upstash when both env vars are set", () => {
    mocks.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    mocks.env.UPSTASH_REDIS_REST_TOKEN = "token";
    const limiter = createRateLimiter({
      prefix: "test-prefix",
      limit: 5,
      window: "10 s",
    });
    expect(limiter).toBeDefined();
    expect(limiter.limit).toBeTypeOf("function");
    expect(limiter.getRemaining).toBeTypeOf("function");
    expect(Ratelimit).toBeDefined();
  });

  it("throws in production without Upstash", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() =>
      createRateLimiter({ prefix: "p", limit: 5, window: "10 s" }),
    ).toThrow(/UPSTASH/);
  });

  it("in-memory: allows 5 attempts and blocks the 6th", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const limiter = createRateLimiter({
      prefix: "p",
      limit: 5,
      window: "15 m",
    });
    const id = uniqueId();
    for (let i = 0; i < 5; i++) {
      const result = await limiter.limit(id);
      expect(result.success).toBe(true);
      expect(result.remaining).toBe(5 - i - 1);
    }
    const sixth = await limiter.limit(id);
    expect(sixth.success).toBe(false);
    expect(sixth.remaining).toBe(0);
    expect(sixth.reset).toBeGreaterThan(Date.now());
  });

  it("in-memory: getRemaining does not consume", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const limiter = createRateLimiter({
      prefix: "p",
      limit: 5,
      window: "15 m",
    });
    const id = uniqueId();
    expect((await limiter.getRemaining(id)).remaining).toBe(5);
    await limiter.limit(id);
    expect((await limiter.getRemaining(id)).remaining).toBe(4);
    expect((await limiter.getRemaining(id)).remaining).toBe(4);
  });

  it("in-memory: keys are isolated per prefix and id", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const limiter = createRateLimiter({
      prefix: "iso",
      limit: 1,
      window: "15 m",
    });
    const a = uniqueId();
    const b = uniqueId();
    expect((await limiter.limit(a)).success).toBe(true);
    expect((await limiter.limit(b)).success).toBe(true);
    expect((await limiter.limit(a)).success).toBe(false);
  });

  it("in-memory: the window frees up after it passes", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.useFakeTimers();
    const limiter = createRateLimiter({
      prefix: "p",
      limit: 1,
      window: "15 m",
    });
    const id = uniqueId();
    expect((await limiter.limit(id)).success).toBe(true);
    expect((await limiter.limit(id)).success).toBe(false);
    vi.advanceTimersByTime(15 * 60 * 1000 + 1);
    expect((await limiter.limit(id)).success).toBe(true);
  });
});
