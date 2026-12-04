import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  signOut: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mocks.getUser, signOut: mocks.signOut },
    from: mocks.from,
  })),
}));

import {
  requireAdmin,
  safeNext,
  signGuestSession,
  verifyGuestSession,
} from "@/lib/auth";

describe("guest session tokens", () => {
  const payload = {
    propertyId: "11111111-1111-4111-8111-111111111111",
    stayId: "22222222-2222-4222-8222-222222222222",
    sessionId: "33333333-3333-4333-8333-333333333333",
    expiresAt: Date.now() + 60_000,
  };

  it("round trips all claims", async () => {
    const token = await signGuestSession(payload);
    const result = await verifyGuestSession(token);
    expect(result).toMatchObject({
      propertyId: payload.propertyId,
      stayId: payload.stayId,
      sessionId: payload.sessionId,
    });
    expect(result?.expiresAt).toBe(Math.floor(payload.expiresAt / 1000) * 1000);
  });

  it("returns null for a tampered token", async () => {
    const token = await signGuestSession(payload);
    const tampered = `${token.slice(0, -2)}xx`;
    await expect(verifyGuestSession(tampered)).resolves.toBeNull();
  });

  it("returns null for a token signed with a different secret", async () => {
    const { SignJWT } = await import("jose");
    const token = await new SignJWT({
      property_id: payload.propertyId,
      stay_id: payload.stayId,
      session_id: payload.sessionId,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime(Math.floor(payload.expiresAt / 1000))
      .sign(new TextEncoder().encode("a-different-secret-with-32+chars!"));
    await expect(verifyGuestSession(token)).resolves.toBeNull();
  });

  it("returns null for an expired token", async () => {
    const token = await signGuestSession({
      ...payload,
      expiresAt: Date.now() - 60_000,
    });
    await expect(verifyGuestSession(token)).resolves.toBeNull();
  });

  it("throws when the secret is shorter than 32 characters", async () => {
    const envModule = await import("@/lib/env");
    const original = envModule.env.GUEST_SESSION_SECRET;
    Object.defineProperty(envModule.env, "GUEST_SESSION_SECRET", {
      value: "too-short",
      configurable: true,
    });
    try {
      await expect(signGuestSession(payload)).rejects.toThrow(/32/);
      const token = await new (await import("jose")).SignJWT({ a: 1 })
        .setProtectedHeader({ alg: "HS256" })
        .sign(new TextEncoder().encode(original));
      await expect(verifyGuestSession(token)).rejects.toThrow(/32/);
    } finally {
      Object.defineProperty(envModule.env, "GUEST_SESSION_SECRET", {
        value: original,
        configurable: true,
      });
    }
  });
});

describe("safeNext", () => {
  it.each(["/admin", "/admin/profile", "/admin/profile?x=1"])(
    "accepts %s",
    (value) => {
      expect(safeNext(value)).toBe(value);
    },
  );

  it.each([
    null,
    undefined,
    "",
    "/",
    "//evil.com",
    "/\evil",
    "\\evil",
    "https://evil.com",
    "/adminx",
    "/administration",
    "/guest",
    "/admin\evil",
  ])("rejects %s and falls back to /admin", (value) => {
    expect(safeNext(value)).toBe("/admin");
  });
});

describe("requireAdmin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.from.mockReturnValue({ select: mocks.select });
    mocks.select.mockReturnValue({ eq: mocks.eq });
    mocks.eq.mockReturnValue({ maybeSingle: mocks.maybeSingle });
  });

  it("redirects to sign-in when there is no user", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    await expect(requireAdmin()).rejects.toThrow(
      "NEXT_REDIRECT:/admin/sign-in",
    );
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("redirects to the sign-out route when the admins row is missing", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(requireAdmin()).rejects.toThrow(
      "NEXT_REDIRECT:/admin/auth/sign-out?error=account_disabled",
    );
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("redirects to the sign-out route when the admins row is soft-deleted", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    mocks.maybeSingle.mockResolvedValue({
      data: { id: "u1", name: "A", phone: null, deleted_at: "2026-01-01" },
      error: null,
    });
    await expect(requireAdmin()).rejects.toThrow(
      "NEXT_REDIRECT:/admin/auth/sign-out?error=account_disabled",
    );
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("returns the user id and profile for a valid admin", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    mocks.maybeSingle.mockResolvedValue({
      data: { id: "u1", name: "Ana", phone: "+34123", deleted_at: null },
      error: null,
    });
    await expect(requireAdmin()).resolves.toEqual({
      userId: "u1",
      admin: { id: "u1", name: "Ana", phone: "+34123" },
    });
    expect(mocks.select).toHaveBeenCalledWith("id, name, phone, deleted_at");
    expect(mocks.eq).toHaveBeenCalledWith("id", "u1");
  });
});
