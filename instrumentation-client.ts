import { sentryOptions } from "@/lib/sentry";

// The Sentry browser SDK is ~120 KB gzip — too heavy for the guest JS
// budget (#13). It is imported dynamically (a separate async chunk, on
// idle) and only when a DSN is configured, so it never ships dead weight.
function init() {
  const load = () =>
    import("@sentry/nextjs").then((Sentry) => {
      Sentry.init(sentryOptions());
      return Sentry;
    });
  if (typeof requestIdleCallback === "function") {
    return new Promise<Awaited<ReturnType<typeof load>>>((resolve) =>
      requestIdleCallback(() => resolve(load())),
    );
  }
  return load();
}

const sentry = process.env.NEXT_PUBLIC_SENTRY_DSN ? init() : null;

export const onRouterTransitionStart: typeof import("@sentry/nextjs").captureRouterTransitionStart =
  (...args) => {
    void sentry?.then((Sentry) => Sentry.captureRouterTransitionStart(...args));
  };
