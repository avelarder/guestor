import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookieValue: undefined as string | undefined,
  getGuestSessionContext: vi.fn(),
  createClient: vi.fn(async () => ({})),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) =>
      name === "guest_session" && mocks.cookieValue
        ? { value: mocks.cookieValue }
        : undefined,
  })),
}));

vi.mock("@/modules/stays/repo", () => ({
  getGuestSessionContext: mocks.getGuestSessionContext,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

import { getGuestSession, signGuestSession } from "@/lib/auth";

const PROPERTY_ID = "11111111-1111-4111-8111-111111111111";
const STAY_ID = "22222222-2222-4222-8222-222222222222";
const SESSION_ID = "33333333-3333-4333-8333-333333333333";

function context(overrides?: {
  session?: Record<string, unknown>;
  stay?: Record<string, unknown>;
  property?: Record<string, unknown>;
}) {
  return {
    session: {
      id: SESSION_ID,
      propertyId: PROPERTY_ID,
      stayId: STAY_ID,
      expiresAt: new Date(Date.now() + 60 * 3_600_000).toISOString(),
      revokedAt: null,
      deletedAt: null,
      ...overrides?.session,
    },
    stay: {
      id: STAY_ID,
      status: "active",
      checkOut: new Date(Date.now() + 48 * 3_600_000).toISOString(),
      deletedAt: null,
      ...overrides?.stay,
    },
    property: { id: PROPERTY_ID, slug: "casa-test", ...overrides?.property },
  };
}

async function issueCookie(expiresAt = Date.now() + 60 * 3_600_000) {
  return signGuestSession({
    propertyId: PROPERTY_ID,
    stayId: STAY_ID,
    sessionId: SESSION_ID,
    expiresAt,
  });
}

describe("getGuestSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cookieValue = undefined;
    mocks.getGuestSessionContext.mockResolvedValue(context());
  });

  it("returns the context for a valid session", async () => {
    mocks.cookieValue = await issueCookie();
    const session = await getGuestSession("casa-test");
    expect(session).toEqual({
      sessionId: SESSION_ID,
      stayId: STAY_ID,
      propertyId: PROPERTY_ID,
      expiresAt: expect.any(String),
      checkOut: expect.any(String),
    });
  });

  it("returns null without a cookie", async () => {
    await expect(getGuestSession("casa-test")).resolves.toBeNull();
    expect(mocks.getGuestSessionContext).not.toHaveBeenCalled();
  });

  it("returns null for a bad JWT", async () => {
    mocks.cookieValue = "not-a-jwt";
    await expect(getGuestSession("casa-test")).resolves.toBeNull();
    expect(mocks.getGuestSessionContext).not.toHaveBeenCalled();
  });

  it("returns null for an expired JWT", async () => {
    mocks.cookieValue = await issueCookie(Date.now() - 60_000);
    await expect(getGuestSession("casa-test")).resolves.toBeNull();
  });

  it("returns null when the slug does not match the session property", async () => {
    mocks.cookieValue = await issueCookie();
    await expect(getGuestSession("other-slug")).resolves.toBeNull();
  });

  it("returns null when the session was issued for another property", async () => {
    mocks.cookieValue = await signGuestSession({
      propertyId: "99999999-9999-4999-8999-999999999999",
      stayId: STAY_ID,
      sessionId: SESSION_ID,
      expiresAt: Date.now() + 3_600_000,
    });
    await expect(getGuestSession("casa-test")).resolves.toBeNull();
  });

  it("returns null for a revoked session", async () => {
    mocks.cookieValue = await issueCookie();
    mocks.getGuestSessionContext.mockResolvedValue(
      context({ session: { revokedAt: new Date().toISOString() } }),
    );
    await expect(getGuestSession("casa-test")).resolves.toBeNull();
  });

  it("returns null for a deleted session", async () => {
    mocks.cookieValue = await issueCookie();
    mocks.getGuestSessionContext.mockResolvedValue(
      context({ session: { deletedAt: new Date().toISOString() } }),
    );
    await expect(getGuestSession("casa-test")).resolves.toBeNull();
  });

  it("returns null for an expired session", async () => {
    mocks.cookieValue = await issueCookie();
    mocks.getGuestSessionContext.mockResolvedValue(
      context({
        session: { expiresAt: new Date(Date.now() - 1000).toISOString() },
      }),
    );
    await expect(getGuestSession("casa-test")).resolves.toBeNull();
  });

  it("returns null for a cancelled stay", async () => {
    mocks.cookieValue = await issueCookie();
    mocks.getGuestSessionContext.mockResolvedValue(
      context({ stay: { status: "cancelled" } }),
    );
    await expect(getGuestSession("casa-test")).resolves.toBeNull();
  });

  it("returns null for a deleted stay", async () => {
    mocks.cookieValue = await issueCookie();
    mocks.getGuestSessionContext.mockResolvedValue(
      context({ stay: { deletedAt: new Date().toISOString() } }),
    );
    await expect(getGuestSession("casa-test")).resolves.toBeNull();
  });

  it("returns null past check_out + 12 h", async () => {
    mocks.cookieValue = await issueCookie();
    mocks.getGuestSessionContext.mockResolvedValue(
      context({
        stay: {
          checkOut: new Date(Date.now() - 13 * 3_600_000).toISOString(),
        },
      }),
    );
    await expect(getGuestSession("casa-test")).resolves.toBeNull();
  });

  it("returns null when the session row is missing", async () => {
    mocks.cookieValue = await issueCookie();
    mocks.getGuestSessionContext.mockResolvedValue(null);
    await expect(getGuestSession("casa-test")).resolves.toBeNull();
  });
});
