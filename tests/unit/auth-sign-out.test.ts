import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signOut: vi.fn(),
  createServerClient: vi.fn(
    (
      _url: string,
      _key: string,
      options: {
        cookies: { setAll: (cookies: unknown[]) => void };
      },
    ) => ({
      auth: {
        signOut: () => {
          options.cookies.setAll([
            { name: "sb-session", value: "", options: { path: "/" } },
          ]);
          return mocks.signOut();
        },
      },
    }),
  ),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: mocks.createServerClient,
}));

import { GET } from "@/app/admin/auth/sign-out/route";

function req(path: string, host = "http://localhost:3000") {
  return new NextRequest(`${host}/admin/auth/sign-out${path}`);
}

describe("admin auth sign-out", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("signs out and redirects to sign-in on NEXT_PUBLIC_APP_URL", async () => {
    mocks.signOut.mockResolvedValue({ error: null });
    const res = await GET(req(""));
    expect(mocks.signOut).toHaveBeenCalled();
    expect(res.headers.get("location")).toBe(
      "https://example.com/admin/sign-in",
    );
    expect(res.headers.get("set-cookie")).toContain("sb-session=");
  });

  it("keeps the account_disabled error param", async () => {
    mocks.signOut.mockResolvedValue({ error: null });
    const res = await GET(req("?error=account_disabled"));
    expect(res.headers.get("location")).toBe(
      "https://example.com/admin/sign-in?error=account_disabled",
    );
  });

  it("ignores other error values", async () => {
    mocks.signOut.mockResolvedValue({ error: null });
    const res = await GET(req("?error=something_else"));
    expect(res.headers.get("location")).toBe(
      "https://example.com/admin/sign-in",
    );
  });

  it("redirects to NEXT_PUBLIC_APP_URL when the request host differs", async () => {
    mocks.signOut.mockResolvedValue({ error: null });
    const res = await GET(req("", "http://127.0.0.1:3000"));
    expect(res.headers.get("location")).toBe(
      "https://example.com/admin/sign-in",
    );
  });
});
