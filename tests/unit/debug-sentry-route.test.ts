import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  connection: vi.fn(async () => {}),
}));

import { GET } from "@/app/api/debug/sentry/route";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/debug/sentry", () => {
  it("returns 404 when NEXT_PUBLIC_SENTRY_DEBUG is not '1'", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DEBUG", "");
    const response = await GET();
    expect(response.status).toBe(404);
  });

  it("throws 'Sentry server test' when the flag is '1'", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DEBUG", "1");
    await expect(GET()).rejects.toThrow("Sentry server test");
  });
});
