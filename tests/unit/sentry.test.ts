import type { Event } from "@sentry/nextjs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { isSentryDebugEnabled, scrubEvent, sentryOptions } from "@/lib/sentry";

function makeEvent(): Event {
  return {
    message: "boom",
    tags: { area: "guest" },
    request: {
      url: "https://example.com/stay",
      cookies: { session: "abc" },
      headers: {
        Cookie: "a=b",
        AUTHORIZATION: "Bearer x",
        "X-Forwarded-For": "1.2.3.4",
        "x-real-ip": "1.2.3.4",
        "User-Agent": "test",
      },
    },
    user: { id: "u1", ip_address: "1.2.3.4" },
  } as unknown as Event;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("scrubEvent", () => {
  it("removes cookies, sensitive headers and user ip", () => {
    const event = scrubEvent(makeEvent());
    expect(event.request?.cookies).toBeUndefined();
    const headers = event.request?.headers ?? {};
    for (const name of Object.keys(headers)) {
      expect(name.toLowerCase()).not.toBe("cookie");
      expect(name.toLowerCase()).not.toBe("authorization");
      expect(name.toLowerCase()).not.toBe("x-forwarded-for");
      expect(name.toLowerCase()).not.toBe("x-real-ip");
    }
    expect(event.user?.ip_address).toBeUndefined();
  });

  it("keeps other data unchanged", () => {
    const event = scrubEvent(makeEvent());
    expect(event.request?.url).toBe("https://example.com/stay");
    expect(event.request?.headers?.["User-Agent"]).toBe("test");
    expect(event.user?.id).toBe("u1");
    expect(event.message).toBe("boom");
    expect(event.tags).toEqual({ area: "guest" });
  });

  it("does not throw on an event without request or user", () => {
    const event = { message: "x" } as Event;
    expect(scrubEvent(event)).toBe(event);
  });
});

describe("sentryOptions", () => {
  it("is disabled with no dsn when NEXT_PUBLIC_SENTRY_DSN is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    const options = sentryOptions();
    expect(options.dsn).toBeFalsy();
    expect(options.enabled).toBe(false);
  });

  it("sets sendDefaultPii false and uses scrubEvent for beforeSend hooks", () => {
    const options = sentryOptions();
    expect(options.sendDefaultPii).toBe(false);
    expect(options.beforeSend).toBe(scrubEvent);
    expect(options.beforeSendTransaction).toBe(scrubEvent);
    expect(options.tracesSampleRate).toBe(0.1);
  });
});

describe("isSentryDebugEnabled", () => {
  it("is true only when NEXT_PUBLIC_SENTRY_DEBUG is '1'", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DEBUG", "1");
    expect(isSentryDebugEnabled()).toBe(true);
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DEBUG", "true");
    expect(isSentryDebugEnabled()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DEBUG", "");
    expect(isSentryDebugEnabled()).toBe(false);
  });
});
