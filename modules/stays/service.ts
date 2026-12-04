import { generateStayCode, hashStayCode } from "@/lib/crypto";
import { createRateLimiter } from "@/lib/rate-limit";
import type { Locale } from "@/modules/i18n/schema";

import {
  createGuestSession,
  createStayRpc,
  findVerifiableStay,
  getTeaserPropertyBySlug,
  regenerateStayCodeRpc,
  revokeStayRpc,
} from "./repo";
import type { StayInput } from "./schema";

export class StayNotFoundError extends Error {
  constructor() {
    super("stay not found");
    this.name = "StayNotFoundError";
  }
}

export class StayInvalidError extends Error {
  constructor() {
    super("stay input is invalid");
    this.name = "StayInvalidError";
  }
}

export class StayCodeCollisionError extends Error {
  constructor() {
    super("could not generate a unique stay code");
    this.name = "StayCodeCollisionError";
  }
}

const MAX_CODE_ATTEMPTS = 5;

function errorCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
  ) {
    return (error as { code: string }).code;
  }
  return undefined;
}

function rethrowMapped(error: unknown): never {
  const code = errorCode(error);
  if (code === "42501") throw new StayNotFoundError();
  if (code === "22023") throw new StayInvalidError();
  throw error;
}

// Each attempt draws a fresh code; a 23505 from the partial unique index
// means another active stay of the property already has the same hash.
async function withCodeRetry<T>(
  propertyId: string,
  call: (codeHash: string) => Promise<T>,
): Promise<{ result: T; code: string }> {
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const code = generateStayCode();
    const codeHash = hashStayCode(propertyId, code);
    try {
      const result = await call(codeHash);
      return { result, code };
    } catch (error) {
      if (errorCode(error) === "23505") continue;
      rethrowMapped(error);
    }
  }
  throw new StayCodeCollisionError();
}

export async function createStay(
  propertyId: string,
  input: StayInput,
): Promise<{ stayId: string; code: string }> {
  const { result: stayId, code } = await withCodeRetry(propertyId, (codeHash) =>
    createStayRpc(propertyId, { ...input, code_hash: codeHash }),
  );
  return { stayId, code };
}

export async function regenerateCode(
  propertyId: string,
  stayId: string,
): Promise<{ stayId: string; code: string }> {
  const { code } = await withCodeRetry(propertyId, (codeHash) =>
    regenerateStayCodeRpc(stayId, codeHash),
  );
  return { stayId, code };
}

export async function revokeStay(stayId: string): Promise<void> {
  try {
    await revokeStayRpc(stayId);
  } catch (error) {
    rethrowMapped(error);
  }
}

const SESSION_GRACE_PERIOD_MS = 12 * 60 * 60 * 1000;

export type VerifyStayCodeResult =
  | { type: "not_found" }
  | { type: "locked"; retryAfter: number }
  | { type: "invalid"; remaining: number }
  | {
      type: "ok";
      sessionId: string;
      stayId: string;
      propertyId: string;
      /** Milliseconds since epoch: stay check_out + 12 h. */
      expiresAt: number;
    };

function secondsUntil(reset: number): number {
  return Math.max(1, Math.ceil((reset - Date.now()) / 1000));
}

// Only failed attempts consume the rate-limit window; unknown slugs and
// malformed codes are rejected before this runs.
export async function verifyStayCode({
  slug,
  code,
  ip,
  locale,
}: {
  slug: string;
  code: string;
  ip: string;
  locale: Locale;
}): Promise<VerifyStayCodeResult> {
  const property = await getTeaserPropertyBySlug(slug);
  if (!property) return { type: "not_found" };

  const limiter = createRateLimiter({
    prefix: "stay-verify",
    limit: 5,
    window: "15 m",
  });
  const key = `${property.id}:${ip}`;
  const peek = await limiter.getRemaining(key);
  if (peek.remaining <= 0) {
    return { type: "locked", retryAfter: secondsUntil(peek.reset) };
  }

  // Codes and hashes must never be logged or sent to Sentry.
  const codeHash = hashStayCode(property.id, code);
  const stay = await findVerifiableStay(property.id, codeHash);

  if (!stay) {
    const result = await limiter.limit(key);
    if (!result.success || result.remaining <= 0) {
      return { type: "locked", retryAfter: secondsUntil(result.reset) };
    }
    return { type: "invalid", remaining: result.remaining };
  }

  const expiresAtMs =
    new Date(stay.checkOut).getTime() + SESSION_GRACE_PERIOD_MS;
  const sessionId = await createGuestSession({
    propertyId: property.id,
    stayId: stay.id,
    expiresAt: new Date(expiresAtMs).toISOString(),
    locale,
  });

  return {
    type: "ok",
    sessionId,
    stayId: stay.id,
    propertyId: property.id,
    expiresAt: expiresAtMs,
  };
}
