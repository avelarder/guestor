import { describe, expect, it } from "vitest";

import { requireAdmin, signGuestSession, verifyGuestSession } from "@/lib/auth";

describe("auth stubs", () => {
  it("signGuestSession throws Not implemented", async () => {
    await expect(
      signGuestSession({ stayId: "s", propertyId: "p", expiresAt: 0 }),
    ).rejects.toThrow("Not implemented");
  });

  it("verifyGuestSession throws Not implemented", async () => {
    await expect(verifyGuestSession("token")).rejects.toThrow(
      "Not implemented",
    );
  });

  it("requireAdmin throws Not implemented", async () => {
    await expect(requireAdmin()).rejects.toThrow("Not implemented");
  });
});
