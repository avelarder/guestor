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
  use: {
    baseURL: "http://localhost:3000",
  },
  projects: [
    { name: "iPhone 14", use: devices["iPhone 14"] },
    { name: "Pixel 7", use: devices["Pixel 7"] },
  ],
  webServer: {
    command: "pnpm dev",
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
      ...supabaseEnv,
    },
  },
});
