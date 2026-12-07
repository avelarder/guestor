import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  createServerClient: vi.fn(() => ({
    auth: { exchangeCodeForSession: mocks.exchangeCodeForSession },
  })),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: mocks.createServerClient,
}));

import { GET } from "@/app/admin/auth/callback/route";

function req(path: string, host = "http://localhost:3000") {
  return new NextRequest(`${host}/admin/auth/callback${path}`);
}

describe("admin auth callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createServerClient.mockReturnValue({
      auth: { exchangeCodeForSession: mocks.exchangeCodeForSession },
    });
  });

  it("exchanges the code and redirects to next", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    const res = await GET(req("?code=abc&next=%2Fadmin%2Fprofile"));
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(res.headers.get("location")).toBe(
      "https://example.com/admin/profile",
    );
  });

  it("falls back to /admin without a next param", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    const res = await GET(req("?code=abc"));
    expect(res.headers.get("location")).toBe("https://example.com/admin");
  });

  it("ignores a malicious next param", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    const res = await GET(req("?code=abc&next=https%3A%2F%2Fevil.com"));
    expect(res.headers.get("location")).toBe("https://example.com/admin");
  });

  it("redirects to sign-in with link_invalid when code is missing", async () => {
    const res = await GET(req(""));
    expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe(
      "https://example.com/admin/sign-in?error=link_invalid",
    );
  });

  it("redirects with link_invalid when the exchange fails", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({
      error: new Error("invalid"),
    });
    const res = await GET(req("?code=bogus"));
    expect(res.headers.get("location")).toBe(
      "https://example.com/admin/sign-in?error=link_invalid",
    );
  });

  it("redirects with link_invalid on provider error params", async () => {
    const res = await GET(
      req("?error=access_denied&error_description=cancelled"),
    );
    expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe(
      "https://example.com/admin/sign-in?error=link_invalid",
    );
  });

  it("redirects to NEXT_PUBLIC_APP_URL when the request host differs", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    const res = await GET(
      req("?code=abc&next=%2Fadmin", "http://127.0.0.1:3000"),
    );
    expect(res.headers.get("location")).toBe("https://example.com/admin");
  });

  it("redirects link_invalid to NEXT_PUBLIC_APP_URL when the request host differs", async () => {
    const res = await GET(req("", "http://127.0.0.1:3000"));
    expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe(
      "https://example.com/admin/sign-in?error=link_invalid",
    );
  });
});
