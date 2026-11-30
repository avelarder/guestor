import { Ratelimit } from "@upstash/ratelimit";
import { describe, expect, it } from "vitest";

import { createRateLimiter } from "@/lib/rate-limit";

describe("createRateLimiter", () => {
  it("returns a Ratelimit instance with the given prefix", () => {
    const limiter = createRateLimiter({
      prefix: "test-prefix",
      limit: 5,
      window: "10 s",
    });
    expect(limiter).toBeInstanceOf(Ratelimit);
    expect((limiter as unknown as { prefix: string }).prefix).toBe(
      "test-prefix",
    );
  });
});
