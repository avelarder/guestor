import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getTeaserPropertyBySlug: vi.fn(),
  findVerifiableStay: vi.fn(),
  createGuestSession: vi.fn(),
  hashStayCode: vi.fn(
    (propertyId: string, code: string) => `hash-${propertyId}-${code}`,
  ),
  getRemaining: vi.fn(),
  limit: vi.fn(),
  getLocale: vi.fn(async () => "en"),
  captureException: vi.fn(),
}));

vi.mock("@/modules/stays/repo", () => ({
  getTeaserPropertyBySlug: mocks.getTeaserPropertyBySlug,
  findVerifiableStay: mocks.findVerifiableStay,
  createGuestSession: mocks.createGuestSession,
}));

vi.mock("@/lib/crypto", () => ({ hashStayCode: mocks.hashStayCode }));

vi.mock("@/lib/rate-limit", () => ({
  createRateLimiter: vi.fn(() => ({
    getRemaining: mocks.getRemaining,
    limit: mocks.limit,
  })),
}));

vi.mock("next-intl/server", () => ({ getLocale: mocks.getLocale }));

vi.mock("@sentry/nextjs", () => ({
  captureException: mocks.captureException,
}));

import { verifyStayCode } from "@/modules/stays/service";
import { POST } from "@/app/api/stay/verify/route";

const PROPERTY = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "casa-test",
  name: "Casa Test",
  defaultLocale: "en" as const,
};

const STAY = {
  id: "22222222-2222-4222-8222-222222222222",
  checkOut: new Date(Date.now() + 48 * 3_600_000).toISOString(),
};

function request({
  body,
  origin,
  ip,
}: {
  body: unknown;
  origin?: string;
  ip?: string;
}) {
  const headers = new Headers({ "content-type": "application/json" });
  if (origin) headers.set("origin", origin);
  if (ip) headers.set("x-forwarded-for", ip);
  return new NextRequest("http://localhost:3000/api/stay/verify", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getTeaserPropertyBySlug.mockResolvedValue(PROPERTY);
  mocks.findVerifiableStay.mockResolvedValue(STAY);
  mocks.createGuestSession.mockResolvedValue(
    "33333333-3333-4333-8333-333333333333",
  );
  mocks.getRemaining.mockResolvedValue({
    remaining: 5,
    reset: Date.now() + 900_000,
  });
  mocks.limit.mockResolvedValue({
    success: true,
    remaining: 4,
    reset: Date.now() + 900_000,
  });
});

describe("POST /api/stay/verify", () => {
  it("rejects a cross-origin Origin with 403", async () => {
    const response = await POST(
      request({
        body: { slug: "casa-test", code: "123456" },
        origin: "https://evil.example.com",
      }),
    );
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "forbidden" });
    expect(mocks.getTeaserPropertyBySlug).not.toHaveBeenCalled();
  });

  it("returns 400 for a malformed body without consuming an attempt", async () => {
    for (const body of [
      null,
      {},
      { slug: "casa-test" },
      { slug: "casa-test", code: "12345" },
      { slug: "casa-test", code: "1234567" },
      { slug: "casa-test", code: "abcdef" },
      "not json",
    ]) {
      const response = await POST(request({ body }));
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: "invalid_format",
      });
    }
    expect(mocks.limit).not.toHaveBeenCalled();
    expect(mocks.findVerifiableStay).not.toHaveBeenCalled();
  });

  it("strips spaces before validating", async () => {
    const response = await POST(
      request({ body: { slug: "casa-test", code: "123 456" } }),
    );
    expect(response.status).toBe(200);
  });

  it("returns 404 for an unknown slug without consuming an attempt", async () => {
    mocks.getTeaserPropertyBySlug.mockResolvedValue(null);
    const response = await POST(
      request({ body: { slug: "nope", code: "123456" } }),
    );
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "not_found" });
    expect(mocks.limit).not.toHaveBeenCalled();
    expect(mocks.findVerifiableStay).not.toHaveBeenCalled();
  });

  it("returns 429 with retryAfter when locked, without a DB match", async () => {
    mocks.getRemaining.mockResolvedValue({
      remaining: 0,
      reset: Date.now() + 300_000,
    });
    const response = await POST(
      request({ body: { slug: "casa-test", code: "123456" } }),
    );
    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      error: "locked",
      retryAfter: 300,
    });
    expect(response.headers.get("retry-after")).toBe("300");
    expect(mocks.findVerifiableStay).not.toHaveBeenCalled();
    expect(mocks.limit).not.toHaveBeenCalled();
  });

  it("returns 401 with remaining for a wrong code and consumes an attempt", async () => {
    mocks.findVerifiableStay.mockResolvedValue(null);
    mocks.limit.mockResolvedValue({
      success: true,
      remaining: 3,
      reset: Date.now() + 900_000,
    });
    const response = await POST(
      request({ body: { slug: "casa-test", code: "000000" }, ip: "1.2.3.4" }),
    );
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: "invalid_code",
      remaining: 3,
    });
    expect(mocks.limit).toHaveBeenCalledWith(`${PROPERTY.id}:1.2.3.4`);
    expect(mocks.createGuestSession).not.toHaveBeenCalled();
  });

  it("returns 429 when the 5th failure consumes the last attempt", async () => {
    mocks.findVerifiableStay.mockResolvedValue(null);
    mocks.limit.mockResolvedValue({
      success: true,
      remaining: 0,
      reset: Date.now() + 120_000,
    });
    const response = await POST(
      request({ body: { slug: "casa-test", code: "000000" } }),
    );
    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      error: "locked",
      retryAfter: 120,
    });
  });

  it("returns 200 and sets the cookie on success", async () => {
    const response = await POST(
      request({ body: { slug: "casa-test", code: "123456" } }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });

    const expectedExpiry = new Date(STAY.checkOut).getTime() + 12 * 3_600_000;
    expect(mocks.createGuestSession).toHaveBeenCalledWith({
      propertyId: PROPERTY.id,
      stayId: STAY.id,
      expiresAt: new Date(expectedExpiry).toISOString(),
      locale: "en",
    });

    const cookie = response.cookies.get("guest_session");
    expect(cookie).toBeDefined();
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("lax");
    expect(cookie?.path).toBe("/");
    const cookieExpiry =
      cookie?.expires instanceof Date ? cookie.expires.getTime() : 0;
    expect(Math.abs(cookieExpiry - expectedExpiry)).toBeLessThan(2000);

    const { verifyGuestSession } = await import("@/lib/auth/guest-session");
    const payload = await verifyGuestSession(cookie?.value ?? "");
    expect(payload).toMatchObject({
      propertyId: PROPERTY.id,
      stayId: STAY.id,
      sessionId: "33333333-3333-4333-8333-333333333333",
    });
  });

  it("returns 503 when the rate-limit backend fails and does not leak the code", async () => {
    mocks.getRemaining.mockRejectedValue(new Error("redis down"));
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await POST(
      request({ body: { slug: "casa-test", code: "123456" } }),
    );
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ error: "unavailable" });
    expect(mocks.captureException).toHaveBeenCalled();
    const sentryArgs = JSON.stringify(mocks.captureException.mock.calls);
    const consoleArgs = JSON.stringify(consoleSpy.mock.calls);
    expect(sentryArgs).not.toContain("123456");
    expect(consoleArgs).not.toContain("123456");
    consoleSpy.mockRestore();
  });
});

describe("verifyStayCode", () => {
  it("does not run the stay lookup while locked", async () => {
    mocks.getRemaining.mockResolvedValue({
      remaining: 0,
      reset: Date.now() + 60_000,
    });
    const result = await verifyStayCode({
      slug: "casa-test",
      code: "123456",
      ip: "9.9.9.9",
      locale: "en",
    });
    expect(result).toEqual({ type: "locked", retryAfter: 60 });
    expect(mocks.findVerifiableStay).not.toHaveBeenCalled();
  });

  it("inserts a session with expires_at = check_out + 12 h", async () => {
    const result = await verifyStayCode({
      slug: "casa-test",
      code: "123456",
      ip: "9.9.9.9",
      locale: "es",
    });
    expect(result).toMatchObject({
      type: "ok",
      stayId: STAY.id,
      propertyId: PROPERTY.id,
      expiresAt: new Date(STAY.checkOut).getTime() + 12 * 3_600_000,
    });
    expect(mocks.createGuestSession).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "es" }),
    );
  });
});
