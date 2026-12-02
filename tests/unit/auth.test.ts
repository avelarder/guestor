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

describe("auth stubs", () => {
  it("signGuestSession throws Not implemented", async () => {
    await expect(
      signGuestSession({ stayId: "s", propertyId: "p", expiresAt: 0 }),
    ).rejects.toThrow("Not implemented");
  });

  it("verifyGuestSession throws Not implemented", async () => {
    await expect(verifyGuestSession("token")).rejects.toThrow(
      "Not implemented",
    );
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
