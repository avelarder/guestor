import { describe, expect, it, vi } from "vitest";

import { parseEnv } from "@/lib/env";

const validEnv = {
  NEXT_PUBLIC_APP_URL: "https://example.com",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
  UPSTASH_REDIS_REST_TOKEN: "token",
  GUEST_SESSION_SECRET: "secret",
  STAY_CODE_PEPPER: "pepper",
};

describe("parseEnv", () => {
  it("parses a valid env", () => {
    const env = parseEnv(validEnv);
    expect(env.NEXT_PUBLIC_APP_URL).toBe("https://example.com");
    expect(env.STAY_CODE_PEPPER).toBe("pepper");
  });

  it("throws naming the missing required var", () => {
    const { STAY_CODE_PEPPER: _omitted, ...rest } = validEnv;
    expect(() => parseEnv(rest)).toThrowError(/STAY_CODE_PEPPER/);
  });

  it("accepts and returns NEXT_PUBLIC_SENTRY_DEBUG", () => {
    const env = parseEnv({ ...validEnv, NEXT_PUBLIC_SENTRY_DEBUG: "1" });
    expect(env.NEXT_PUBLIC_SENTRY_DEBUG).toBe("1");
  });

  it("allows optional vars to be absent", () => {
    const env = parseEnv(validEnv);
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.TWILIO_ACCOUNT_SID).toBeUndefined();
  });
});

describe("SKIP_ENV_VALIDATION", () => {
  it("skips validation and returns raw values", async () => {
    const saved = { ...process.env };
    try {
      for (const key of Object.keys(validEnv)) {
        delete process.env[key];
      }
      process.env.SKIP_ENV_VALIDATION = "1";
      vi.resetModules();
      const { env } = await import("@/lib/env");
      expect(env.NEXT_PUBLIC_APP_URL).toBeUndefined();
    } finally {
      process.env = saved;
      vi.resetModules();
    }
  });
});
