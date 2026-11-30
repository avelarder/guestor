import "server-only";

export type GuestSessionPayload = {
  stayId: string;
  propertyId: string;
  expiresAt: number;
};

export async function signGuestSession(
  _payload: GuestSessionPayload,
): Promise<string> {
  throw new Error("Not implemented");
}

export async function verifyGuestSession(
  _token: string,
): Promise<GuestSessionPayload> {
  throw new Error("Not implemented");
}

export async function requireAdmin(): Promise<{ userId: string }> {
  throw new Error("Not implemented");
}
