import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(async () => ({
    userId: "u1",
    admin: { id: "u1", name: null, phone: null },
  })),
  from: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  signInWithOtp: vi.fn(),
  signInWithOAuth: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth")>();
  return { ...original, requireAdmin: mocks.requireAdmin };
});

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: mocks.from,
    auth: {
      signInWithOtp: mocks.signInWithOtp,
      signInWithOAuth: mocks.signInWithOAuth,
    },
  })),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

import {
  requestMagicLink,
  signInWithGoogle,
  updateProfile,
} from "@/modules/admins/actions";

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

describe("updateProfile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({
      userId: "u1",
      admin: { id: "u1", name: null, phone: null },
    });
    mocks.from.mockReturnValue({ update: mocks.update });
    mocks.update.mockReturnValue({ eq: mocks.eq });
    mocks.eq.mockResolvedValue({ error: null });
  });

  it("returns field errors without touching the DB on invalid input", async () => {
    const state = await updateProfile(
      { status: "idle" },
      form({ name: " ", phone: "123" }),
    );
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.name).toEqual(["errorNameRequired"]);
    expect(state.fieldErrors?.phone).toEqual(["errorPhoneInvalid"]);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("updates only name and phone scoped to the caller", async () => {
    const state = await updateProfile(
      { status: "idle" },
      form({ name: " Ana ", phone: "+34 600-111-222" }),
    );
    expect(state.status).toBe("success");
    expect(mocks.from).toHaveBeenCalledWith("admins");
    expect(mocks.update).toHaveBeenCalledWith({
      name: "Ana",
      phone: "+34600111222",
    });
    expect(mocks.eq).toHaveBeenCalledWith("id", "u1");
  });

  it("saves an empty phone as null", async () => {
    await updateProfile({ status: "idle" }, form({ name: "Ana", phone: "" }));
    expect(mocks.update).toHaveBeenCalledWith({ name: "Ana", phone: null });
  });
});

describe("requestMagicLink", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.signInWithOtp.mockResolvedValue({ error: null });
  });

  it("returns a field error and sends nothing for an invalid email", async () => {
    const state = await requestMagicLink(
      { status: "idle" },
      form({ email: "not-an-email" }),
    );
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.email).toEqual(["errorEmailInvalid"]);
    expect(mocks.signInWithOtp).not.toHaveBeenCalled();
  });

  it("requests an OTP with shouldCreateUser and the callback redirect", async () => {
    const state = await requestMagicLink(
      { status: "idle" },
      form({ email: "ana@example.com", next: "/admin/profile" }),
    );
    expect(state.status).toBe("sent");
    expect(mocks.signInWithOtp).toHaveBeenCalledWith({
      email: "ana@example.com",
      options: {
        shouldCreateUser: true,
        emailRedirectTo:
          "https://example.com/admin/auth/callback?next=%2Fadmin%2Fprofile",
      },
    });
  });

  it("falls back to /admin for a malicious next", async () => {
    await requestMagicLink(
      { status: "idle" },
      form({ email: "ana@example.com", next: "//evil.com" }),
    );
    expect(mocks.signInWithOtp).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          emailRedirectTo:
            "https://example.com/admin/auth/callback?next=%2Fadmin",
        }),
      }),
    );
  });

  it("returns a form error when Supabase fails", async () => {
    mocks.signInWithOtp.mockResolvedValue({ error: new Error("rate limited") });
    const state = await requestMagicLink(
      { status: "idle" },
      form({ email: "ana@example.com" }),
    );
    expect(state).toEqual({
      status: "error",
      formError: "errorMagicLinkFailed",
    });
  });
});

describe("signInWithGoogle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects to the OAuth URL with the callback redirectTo", async () => {
    mocks.signInWithOAuth.mockResolvedValue({
      data: { url: "https://accounts.google.com/o/oauth2?x=1" },
      error: null,
    });
    await expect(
      signInWithGoogle(form({ next: "/admin/profile" })),
    ).rejects.toThrow("NEXT_REDIRECT:https://accounts.google.com/o/oauth2?x=1");
    expect(mocks.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo:
          "https://example.com/admin/auth/callback?next=%2Fadmin%2Fprofile",
      },
    });
  });

  it.each([
    { data: { url: null }, error: new Error("provider disabled") },
    { data: {}, error: null },
  ])("redirects to oauth_failed on error or missing url (%#)", async (res) => {
    mocks.signInWithOAuth.mockResolvedValue(res);
    await expect(signInWithGoogle(form({}))).rejects.toThrow(
      "NEXT_REDIRECT:/admin/sign-in?error=oauth_failed",
    );
  });
});
