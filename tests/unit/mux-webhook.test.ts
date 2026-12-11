import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  env: { MUX_WEBHOOK_SECRET: "test-mux-secret" } as Record<
    string,
    string | undefined
  >,
  send: vi.fn(),
}));

vi.mock("@/lib/env", () => ({ env: mocks.env }));

vi.mock("next/server", () => ({
  connection: vi.fn(async () => {}),
}));

import { inngest } from "@/lib/inngest/client";
import { POST } from "@/app/api/webhooks/mux/route";

const mediaId = "a0000000-0000-0000-0000-0000000000aa";
const propertyId = "a0000000-0000-0000-0000-000000000010";
const sectionId = "a0000000-0000-0000-0000-000000000011";

async function sign(body: string, secret: string, timestamp?: number) {
  const t = timestamp ?? Math.floor(Date.now() / 1000);
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const raw = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode(`${t}.${body}`),
  );
  const hex = Array.from(new Uint8Array(raw))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `t=${t},v1=${hex}`;
}

function muxEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: "evt_123",
    type: "video.asset.ready",
    created_at: new Date().toISOString(),
    data: {
      id: "mux-asset-1",
      upload_id: "up-1",
      passthrough: `${propertyId}:${sectionId}:${mediaId}`,
      ...((overrides.data as Record<string, unknown>) ?? {}),
    },
    ...overrides,
  };
}

async function post(body: string, signature?: string) {
  const headers = new Headers();
  if (signature) headers.set("mux-signature", signature);
  return POST(
    new Request("https://app.test/api/webhooks/mux", {
      method: "POST",
      headers,
      body,
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.env.MUX_WEBHOOK_SECRET = "test-mux-secret";
  vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["x"] } as never);
});

describe("POST /api/webhooks/mux", () => {
  it("forwards a correctly signed video.asset.ready event", async () => {
    const body = JSON.stringify(muxEvent());
    const res = await post(body, await sign(body, "test-mux-secret"));
    expect(res.status).toBe(200);
    expect(inngest.send).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "mux.video.asset.ready",
        id: "mux-evt_123",
        data: {
          mediaId,
          propertyId,
          sectionId,
          muxAssetId: "mux-asset-1",
          muxUploadId: "up-1",
        },
      }),
    );
  });

  it("forwards video.asset.errored to the errored event", async () => {
    const body = JSON.stringify(muxEvent({ type: "video.asset.errored" }));
    const res = await post(body, await sign(body, "test-mux-secret"));
    expect(res.status).toBe(200);
    expect(inngest.send).toHaveBeenCalledWith(
      expect.objectContaining({ name: "mux.video.asset.errored" }),
    );
  });

  it("returns 401 without a signature header", async () => {
    const res = await post(JSON.stringify(muxEvent()));
    expect(res.status).toBe(401);
    expect(inngest.send).not.toHaveBeenCalled();
  });

  it("returns 401 for a wrong signature", async () => {
    const body = JSON.stringify(muxEvent());
    const res = await post(body, await sign(body, "other-secret"));
    expect(res.status).toBe(401);
    expect(inngest.send).not.toHaveBeenCalled();
  });

  it("returns 401 for a stale timestamp and a tampered body", async () => {
    const body = JSON.stringify(muxEvent());
    const stale = Math.floor(Date.now() / 1000) - 3600;
    const res = await post(body, await sign(body, "test-mux-secret", stale));
    expect(res.status).toBe(401);
    // A body signed for different content also fails.
    const res2 = await post(body + " ", await sign(body, "test-mux-secret"));
    expect(res2.status).toBe(401);
    expect(inngest.send).not.toHaveBeenCalled();
  });

  it("returns 503 when MUX_WEBHOOK_SECRET is not set", async () => {
    mocks.env.MUX_WEBHOOK_SECRET = "";
    const body = JSON.stringify(muxEvent());
    const res = await post(body, "t=1,v1=abc");
    expect(res.status).toBe(503);
    expect(inngest.send).not.toHaveBeenCalled();
  });

  it("ignores unhandled event types with 200", async () => {
    const body = JSON.stringify(muxEvent({ type: "video.asset.created" }));
    const res = await post(body, await sign(body, "test-mux-secret"));
    expect(res.status).toBe(200);
    expect(inngest.send).not.toHaveBeenCalled();
  });

  it("ignores unparseable passthrough with 200", async () => {
    const body = JSON.stringify(
      muxEvent({ data: { passthrough: "not-a-passthrough" } }),
    );
    const res = await post(body, await sign(body, "test-mux-secret"));
    expect(res.status).toBe(200);
    expect(inngest.send).not.toHaveBeenCalled();
  });

  it("ignores a passthrough whose parts are not UUIDs with 200", async () => {
    const body = JSON.stringify(muxEvent({ data: { passthrough: "a:b:c" } }));
    const res = await post(body, await sign(body, "test-mux-secret"));
    expect(res.status).toBe(200);
    expect(inngest.send).not.toHaveBeenCalled();
  });

  it("returns 500 when forwarding to Inngest fails", async () => {
    vi.spyOn(inngest, "send").mockRejectedValue(new Error("down"));
    const body = JSON.stringify(muxEvent());
    const res = await post(body, await sign(body, "test-mux-secret"));
    expect(res.status).toBe(500);
  });
});
