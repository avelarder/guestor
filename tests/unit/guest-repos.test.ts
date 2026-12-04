import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const db = {
    select: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    order: vi.fn(),
    maybeSingle: vi.fn(),
    then: undefined as unknown,
  };
  db.select.mockImplementation(() => db);
  db.eq.mockImplementation(() => db);
  db.is.mockImplementation(() => db);
  db.order.mockImplementation(() => db);
  const singleResult = { data: null as unknown, error: null as unknown };
  db.maybeSingle.mockImplementation(() => Promise.resolve(singleResult));
  (db as Record<string, unknown>).then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve({ data: [], error: null }).then(resolve);
  const rpc = vi.fn(async (): Promise<{ data: unknown; error: unknown }> => ({
    data: null,
    error: null,
  }));
  return { db, singleResult, rpc, from: vi.fn(() => db) };
});

vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: vi.fn(() => ({
    from: mocks.from,
    rpc: mocks.rpc,
  })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ from: mocks.from })),
}));

import {
  getGuestProperty,
  getGuestWifiPassword,
} from "@/modules/properties/repo";
import { getGuestSection } from "@/modules/sections/repo";

const propertyId = "a0000000-0000-0000-0000-000000000010";
const sectionId = "b0000000-0000-0000-0000-000000000020";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.singleResult.data = null;
  mocks.singleResult.error = null;
  mocks.db.select.mockImplementation(() => mocks.db);
  mocks.db.eq.mockImplementation(() => mocks.db);
  mocks.db.is.mockImplementation(() => mocks.db);
  mocks.db.maybeSingle.mockImplementation(() =>
    Promise.resolve(mocks.singleResult),
  );
});

describe("getGuestProperty", () => {
  it("filters by property id and deleted_at", async () => {
    await getGuestProperty(propertyId);
    expect(mocks.from).toHaveBeenCalledWith("properties");
    expect(mocks.db.eq).toHaveBeenCalledWith("id", propertyId);
    expect(mocks.db.is).toHaveBeenCalledWith("deleted_at", null);
  });

  it("maps the guest-facing fields", async () => {
    mocks.singleResult.data = {
      id: propertyId,
      slug: "casa",
      name: "Casa",
      timezone: "Europe/Madrid",
      wifi_ssid: "Net",
      wifi_secret_id: "sec",
      checkin_time: "15:00",
      checkout_time: "11:00",
    };
    await expect(getGuestProperty(propertyId)).resolves.toEqual({
      id: propertyId,
      slug: "casa",
      name: "Casa",
      timezone: "Europe/Madrid",
      wifiSsid: "Net",
      hasWifiPassword: true,
      checkinTime: "15:00",
      checkoutTime: "11:00",
    });
  });

  it("returns null for a malformed id without querying", async () => {
    await expect(getGuestProperty("nope")).resolves.toBeNull();
    expect(mocks.from).not.toHaveBeenCalled();
  });
});

describe("getGuestWifiPassword", () => {
  it("calls the RPC with the property id", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: "secret-pw", error: null });
    await expect(getGuestWifiPassword(propertyId)).resolves.toBe("secret-pw");
    expect(mocks.rpc).toHaveBeenCalledWith("get_guest_wifi_password", {
      p_property_id: propertyId,
    });
  });

  it("returns null for a malformed id without querying", async () => {
    await expect(getGuestWifiPassword("nope")).resolves.toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("getGuestSection", () => {
  it("filters by section id, property id and deleted_at", async () => {
    await getGuestSection(propertyId, sectionId);
    expect(mocks.from).toHaveBeenCalledWith("sections");
    expect(mocks.db.eq).toHaveBeenCalledWith("id", sectionId);
    expect(mocks.db.eq).toHaveBeenCalledWith("property_id", propertyId);
    expect(mocks.db.is).toHaveBeenCalledWith("deleted_at", null);
  });

  it("returns null when the section belongs to another property", async () => {
    await expect(getGuestSection(propertyId, sectionId)).resolves.toBeNull();
  });

  it("rejects malformed ids without querying", async () => {
    await expect(getGuestSection(propertyId, "bad")).resolves.toBeNull();
    await expect(getGuestSection("bad", sectionId)).resolves.toBeNull();
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
