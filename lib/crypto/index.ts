import "server-only";

import { createHmac, randomInt } from "node:crypto";

import { env } from "@/lib/env";

// Codes and hashes must never be logged or sent to Sentry.

export function generateStayCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

// The property id in the HMAC message makes the same code hash differently
// per property, so a code can only unlock the stay it was issued for.
export function hashStayCode(propertyId: string, code: string): string {
  if (!env.STAY_CODE_PEPPER) {
    throw new Error("STAY_CODE_PEPPER is not set");
  }
  return createHmac("sha256", env.STAY_CODE_PEPPER)
    .update(`${propertyId}:${code}`)
    .digest("hex");
}
