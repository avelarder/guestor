import type { Event } from "@sentry/nextjs";

const SENSITIVE_REQUEST_HEADERS = new Set([
  "cookie",
  "authorization",
  "x-forwarded-for",
  "x-real-ip",
]);

/**
 * Removes credentials and client-identifying data from a Sentry event before
 * it leaves the process. Everything else is left untouched.
 */
export function scrubEvent<T extends Event>(event: T): T {
  if (event.request) {
    delete event.request.cookies;
    if (event.request.headers) {
      for (const name of Object.keys(event.request.headers)) {
        if (SENSITIVE_REQUEST_HEADERS.has(name.toLowerCase())) {
          delete event.request.headers[name];
        }
      }
    }
  }
  if (event.user) {
    delete event.user.ip_address;
  }
  return event;
}

/**
 * Options shared by the browser, Node.js and edge Sentry SDKs.
 * NEXT_PUBLIC_* reads must stay as literal `process.env.X` expressions so they
 * are inlined into the client bundle.
 */
export function sentryOptions() {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  return {
    dsn,
    enabled: Boolean(dsn),
    environment:
      process.env.NEXT_PUBLIC_VERCEL_ENV ??
      process.env.VERCEL_ENV ??
      "development",
    tracesSampleRate: 0.1,
    sendDefaultPii: false,
    beforeSend: scrubEvent,
    beforeSendTransaction: scrubEvent,
  };
}

export function isSentryDebugEnabled(): boolean {
  return process.env.NEXT_PUBLIC_SENTRY_DEBUG === "1";
}
