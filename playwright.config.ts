import { defineConfig, devices } from "@playwright/test";

const supabaseEnv = Object.fromEntries(
  [
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
  ]
    .filter((key) => process.env[key])
    .map((key) => [key, process.env[key] as string]),
);

export default defineConfig({
  testDir: "tests/e2e",
  // Fails the run if the wrapped web server logged an instant-validation
  // error (see scripts/e2e-web-server.mjs).
  globalTeardown: "./tests/e2e/global-teardown.ts",
  use: {
    baseURL: "http://localhost:3000",
  },
  projects: [
    { name: "iPhone 14", use: devices["iPhone 14"] },
    { name: "Pixel 7", use: devices["Pixel 7"] },
  ],
  webServer: {
    // E2E_PROD=1 measures real bundle sizes (guest-js-budget.spec.ts);
    // the default stays the fast dev server.
    command:
      process.env.E2E_PROD === "1" ? "pnpm build && pnpm start" : "pnpm dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    env: {
      SKIP_ENV_VALIDATION: "1",
      // Magic-link PKCE cookies must live on the same host as baseURL.
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      // CI has no .env.local and env validation is skipped, so stay codes
      // need a test-only pepper. Never use this value outside e2e.
      STAY_CODE_PEPPER:
        process.env.STAY_CODE_PEPPER ?? "e2e-only-stay-code-pepper",
      // Test-only secret (32+ chars) for signing guest session JWTs.
      GUEST_SESSION_SECRET:
        process.env.GUEST_SESSION_SECRET ??
        "e2e-only-guest-session-secret-0123456789abcdef",
      // e2e exercises the in-memory rate limiter (no Upstash in CI/local).
      UPSTASH_REDIS_REST_URL:
        process.env.E2E_UPSTASH === "1"
          ? (process.env.UPSTASH_REDIS_REST_URL ?? "")
          : "",
      UPSTASH_REDIS_REST_TOKEN:
        process.env.E2E_UPSTASH === "1"
          ? (process.env.UPSTASH_REDIS_REST_TOKEN ?? "")
          : "",
      // No Mux credentials in e2e: video uploads must be rejected as
      // unavailable even if .env.local has real values.
      MUX_TOKEN_ID: "",
      MUX_TOKEN_SECRET: "",
      // Inngest is unconfigured in e2e: event sends fail fast and the
      // best-effort emit/swallow path is exercised.
      INNGEST_EVENT_KEY: "",
      // /api/ask runs in search-only mode in e2e: no OpenAI key, ever.
      OPENAI_API_KEY: "",
      ...supabaseEnv,
    },
  },
});
