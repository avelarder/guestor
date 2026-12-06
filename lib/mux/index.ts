import "server-only";

import { Mux } from "@mux/ts";

import { env } from "@/lib/env";

export function isMuxConfigured(): boolean {
  return Boolean(env.MUX_TOKEN_ID && env.MUX_TOKEN_SECRET);
}

export function getMuxClient(): Mux | null {
  if (!isMuxConfigured()) return null;
  return new Mux({
    tokenId: env.MUX_TOKEN_ID,
    tokenSecret: env.MUX_TOKEN_SECRET,
  });
}
