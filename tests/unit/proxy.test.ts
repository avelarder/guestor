import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser: mocks.getUser },
  })),
}));

import { signGuestSession } from "@/lib/auth/guest-session";
import { proxy } from "@/proxy";

const PAYLOAD = {
  propertyId: "11111111-1111-4111-8111-111111111111",
  stayId: "22222222-2222-4222-8222-222222222222",
  sessionId: "33333333-3333-4333-8333-333333333333",
  expiresAt: Date.now() + 3_600_000,
};

function req(path: string, cookie?: string, headers?: Record<string, string>) {
  const h = new Headers(headers);
  if (cookie) h.set("cookie", `guest_session=${cookie}`);
  return new NextRequest(`http://localhost:3000${path}`, { headers: h });
}

describe("proxy guest guard", () => {
  it("redirects a sub-path without a cookie to /{slug}", async () => {
    const response = await proxy(req("/casa-test/sections"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/casa-test",
    );
  });

  it("redirects a sub-path with an invalid cookie and deletes it", async () => {
    const response = await proxy(req("/casa-test/sections", "bad-token"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/casa-test",
    );
    const setCookie = response.headers.get("set-cookie");
    expect(setCookie).toContain("guest_session=");
  });

  it("lets a sub-path through with a valid cookie", async () => {
    const token = await signGuestSession(PAYLOAD);
    const response = await proxy(req("/casa-test/sections", token));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("lets /{slug} through without a cookie", async () => {
    const response = await proxy(req("/casa-test"));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("deletes an invalid cookie on the teaser page", async () => {
    const response = await proxy(req("/casa-test", "bad-token"));
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("guest_session=");
  });

  it("ignores api and reserved paths for the sub-path redirect", async () => {
    const response = await proxy(req("/api/stay/verify"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("does not touch the cookie on /api/stay/verify, even invalid", async () => {
    const response = await proxy(req("/api/stay/verify", "bad-token"));
    expect(response.status).toBe(200);
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).not.toContain("guest_session");
  });
});

describe("proxy admin guard (unchanged)", () => {
  it("redirects signed-out admins to sign-in", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    const response = await proxy(req("/admin"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/admin/sign-in");
  });

  it("lets signed-in admins through", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    const response = await proxy(req("/admin"));
    expect(response.status).toBe(200);
  });
});
