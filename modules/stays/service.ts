import { generateStayCode, hashStayCode } from "@/lib/crypto";

import { createStayRpc, regenerateStayCodeRpc, revokeStayRpc } from "./repo";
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
