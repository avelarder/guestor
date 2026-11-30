import { defineConfig, devices } from "@playwright/test";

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
    env: { SKIP_ENV_VALIDATION: "1" },
  },
});
