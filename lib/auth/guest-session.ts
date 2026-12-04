import { SignJWT, jwtVerify } from "jose";

import { env } from "@/lib/env";

// Session tokens and stay codes must never be logged or sent to Sentry.

export const GUEST_SESSION_COOKIE = "guest_session";

const MIN_SECRET_LENGTH = 32;

export type GuestSessionPayload = {
  propertyId: string;
  stayId: string;
  sessionId: string;
  /** Milliseconds since epoch. */
  expiresAt: number;
};

function secretKey(): Uint8Array {
  const secret = env.GUEST_SESSION_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error("GUEST_SESSION_SECRET must be at least 32 characters long");
  }
  return new TextEncoder().encode(secret);
}

export async function signGuestSession({
  propertyId,
  stayId,
  sessionId,
  expiresAt,
}: GuestSessionPayload): Promise<string> {
  return new SignJWT({
    property_id: propertyId,
    stay_id: stayId,
    session_id: sessionId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt / 1000))
    .sign(secretKey());
}

export async function verifyGuestSession(
  token: string,
): Promise<GuestSessionPayload | null> {
  const key = secretKey();
  let payload;
  try {
    ({ payload } = await jwtVerify(token, key));
  } catch {
    return null;
  }

  const { property_id, stay_id, session_id, exp } = payload;
  if (
    typeof property_id !== "string" ||
    typeof stay_id !== "string" ||
    typeof session_id !== "string" ||
    typeof exp !== "number"
  ) {
    return null;
  }

  return {
    propertyId: property_id,
    stayId: stay_id,
    sessionId: session_id,
    expiresAt: exp * 1000,
  };
}
