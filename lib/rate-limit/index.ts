import { Ratelimit, type Duration } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

import { env } from "@/lib/env";

export type RateLimitResult = {
  success: boolean;
  remaining: number;
  /** Epoch milliseconds when the window frees a slot. */
  reset: number;
};

export type RateLimiter = {
  limit(id: string): Promise<RateLimitResult>;
  /** Peeks at the window without consuming an attempt. */
  getRemaining(id: string): Promise<{ remaining: number; reset: number }>;
};

const WINDOW_UNITS: Record<string, number> = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

function windowToMs(window: Duration): number {
  const match = /^(\d+)\s*(ms|s|m|h|d)$/.exec(window.trim());
  const unit = match?.[2] as keyof typeof WINDOW_UNITS | undefined;
  const mult = unit !== undefined ? WINDOW_UNITS[unit] : undefined;
  if (!match || mult === undefined) {
    throw new Error(`Unsupported rate-limit window: ${window}`);
  }
  return Number(match[1] ?? 0) * mult;
}

// Module-level so the window survives across requests in the dev server.
const memoryBuckets = new Map<string, number[]>();

function createMemoryLimiter({
  prefix,
  limit,
  window,
}: {
  prefix: string;
  limit: number;
  window: Duration;
}): RateLimiter {
  const windowMs = windowToMs(window);

  function prune(id: string, now: number): number[] {
    const key = `${prefix}:${id}`;
    const hits = (memoryBuckets.get(key) ?? []).filter(
      (timestamp) => timestamp > now - windowMs,
    );
    memoryBuckets.set(key, hits);
    return hits;
  }

  function resetFor(hits: number[], now: number): number {
    const oldest = hits[0];
    return oldest !== undefined ? oldest + windowMs : now + windowMs;
  }

  return {
    async limit(id) {
      const now = Date.now();
      const hits = prune(id, now);
      const success = hits.length < limit;
      if (success) hits.push(now);
      return {
        success,
        remaining: Math.max(0, limit - hits.length),
        reset: resetFor(hits, now),
      };
    },
    async getRemaining(id) {
      const now = Date.now();
      const hits = prune(id, now);
      return {
        remaining: Math.max(0, limit - hits.length),
        reset: resetFor(hits, now),
      };
    },
  };
}

function createUpstashLimiter({
  prefix,
  limit,
  window,
}: {
  prefix: string;
  limit: number;
  window: Duration;
}): RateLimiter {
  const ratelimit = new Ratelimit({
    redis: new Redis({
      url: env.UPSTASH_REDIS_REST_URL,
      token: env.UPSTASH_REDIS_REST_TOKEN,
    }),
    limiter: Ratelimit.slidingWindow(limit, window),
    prefix,
  });

  return {
    async limit(id) {
      const result = await ratelimit.limit(id);
      return {
        success: result.success,
        remaining: result.remaining,
        reset: result.reset,
      };
    },
    async getRemaining(id) {
      return ratelimit.getRemaining(id);
    },
  };
}

// Upstash in production; an in-memory sliding window for local dev and CI
// e2e, which have no Upstash. Production without Upstash fails fast.
export function createRateLimiter(config: {
  prefix: string;
  limit: number;
  window: Duration;
}): RateLimiter {
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    return createUpstashLimiter(config);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required in production",
    );
  }
  return createMemoryLimiter(config);
}
