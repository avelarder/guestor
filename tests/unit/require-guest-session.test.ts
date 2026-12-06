import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookieValue: undefined as string | undefined,
  getGuestSessionContext: vi.fn(),
  createClient: vi.fn(async () => ({})),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) =>
      name === "guest_session" && mocks.cookieValue
        ? { value: mocks.cookieValue }
        : undefined,
  })),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

vi.mock("@/modules/stays/repo", () => ({
  getGuestSessionContext: mocks.getGuestSessionContext,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

import { requireGuestSession, signGuestSession } from "@/lib/auth";

const PROPERTY_ID = "11111111-1111-4111-8111-111111111111";
const STAY_ID = "22222222-2222-4222-8222-222222222222";
const SESSION_ID = "33333333-3333-4333-8333-333333333333";

describe("requireGuestSession", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mocks.getGuestSessionContext.mockResolvedValue({
      session: {
        id: SESSION_ID,
        propertyId: PROPERTY_ID,
        stayId: STAY_ID,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        revokedAt: null,
        deletedAt: null,
      },
      stay: {
        id: STAY_ID,
        status: "active",
        checkOut: new Date(Date.now() + 48 * 3_600_000).toISOString(),
        deletedAt: null,
      },
      property: { id: PROPERTY_ID, slug: "casa-test" },
    });
    mocks.cookieValue = await signGuestSession({
      propertyId: PROPERTY_ID,
      stayId: STAY_ID,
      sessionId: SESSION_ID,
      expiresAt: Date.now() + 3_600_000,
    });
  });

  it("returns the session with checkOut when valid", async () => {
    const session = await requireGuestSession("casa-test");
    expect(session.propertyId).toBe(PROPERTY_ID);
    expect(session.checkOut).toEqual(expect.any(String));
  });

  it("redirects to /{slug} when there is no session", async () => {
    mocks.cookieValue = undefined;
    await expect(requireGuestSession("casa-test")).rejects.toThrow(
      "NEXT_REDIRECT:/casa-test",
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/casa-test");
  });

  it("redirects when the session was revoked", async () => {
    mocks.getGuestSessionContext.mockResolvedValue({
      session: {
        id: SESSION_ID,
        propertyId: PROPERTY_ID,
        stayId: STAY_ID,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        revokedAt: new Date().toISOString(),
        deletedAt: null,
      },
      stay: {
        id: STAY_ID,
        status: "active",
        checkOut: new Date(Date.now() + 48 * 3_600_000).toISOString(),
        deletedAt: null,
      },
      property: { id: PROPERTY_ID, slug: "casa-test" },
    });
    await expect(requireGuestSession("casa-test")).rejects.toThrow(
      "NEXT_REDIRECT:/casa-test",
    );
  });
});
