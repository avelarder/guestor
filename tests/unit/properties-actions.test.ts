import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const db = {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    order: vi.fn(),
    single: vi.fn(),
    maybeSingle: vi.fn(),
  };
  db.select.mockImplementation(() => db);
  db.insert.mockImplementation(() => db);
  db.update.mockImplementation(() => db);
  db.eq.mockImplementation(() => db);
  db.is.mockImplementation(() => db);
  db.order.mockImplementation(() => db);
  return {
    db,
    rpc: vi.fn(),
    requireAdmin: vi.fn(async () => ({
      userId: "u1",
      admin: { id: "u1", name: "A", phone: null },
    })),
    redirect: vi.fn((url: string) => {
      throw new Error(`NEXT_REDIRECT:${url}`);
    }),
    revalidatePath: vi.fn(),
  };
});

vi.mock("@/lib/auth", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth")>();
  return { ...original, requireAdmin: mocks.requireAdmin };
});

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: vi.fn(() => mocks.db),
    rpc: mocks.rpc,
  })),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

import {
  clearWifiPassword,
  createProperty,
  deleteProperty,
  setWifiPassword,
  updateProperty,
} from "@/modules/properties/actions";

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const validForm = {
  name: "Casa Sol",
  slug: "casa-sol-1a2b",
  address: "",
  city: "Málaga",
  lat: "",
  lng: "",
  timezone: "Europe/Madrid",
  default_locale: "es",
  checkin_time: "15:00",
  checkout_time: "11:00",
  wifi_ssid: "CasaSolWiFi",
};

const propertyId = "a0000000-0000-0000-0000-000000000010";
const propertyRow = {
  id: propertyId,
  slug: "casa-sol-1a2b",
  name: "Casa Sol",
  address: null,
  city: "Málaga",
  lat: null,
  lng: null,
  timezone: "Europe/Madrid",
  default_locale: "es",
  wifi_ssid: "CasaSolWiFi",
  wifi_secret_id: null,
  checkin_time: "15:00",
  checkout_time: "11:00",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({
    userId: "u1",
    admin: { id: "u1", name: "A", phone: null },
  });
  mocks.rpc.mockResolvedValue({ error: null });
});

describe("createProperty", () => {
  it("inserts and redirects to the edit page", async () => {
    mocks.db.single.mockResolvedValue({ data: { id: "new-id" }, error: null });
    await expect(
      createProperty({ status: "idle" }, form(validForm)),
    ).rejects.toThrow("NEXT_REDIRECT:/admin/properties/new-id");
    expect(mocks.db.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        owner_id: "u1",
        slug: "casa-sol-1a2b",
        name: "Casa Sol",
      }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin");
  });

  it("returns field errors without touching the DB on invalid input", async () => {
    const state = await createProperty(
      { status: "idle" },
      form({ ...validForm, name: " ", timezone: "nope" }),
    );
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.name).toEqual(["errorNameRequired"]);
    expect(state.fieldErrors?.timezone?.length).toBeGreaterThan(0);
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it("maps 23505 on a user-supplied slug to a slug field error", async () => {
    mocks.db.single.mockResolvedValue({
      data: null,
      error: { code: "23505" },
    });
    const state = await createProperty({ status: "idle" }, form(validForm));
    expect(state).toEqual({
      status: "error",
      fieldErrors: { slug: ["errorSlugTaken"] },
    });
  });

  it("retries a generated slug on 23505 and succeeds", async () => {
    mocks.db.single
      .mockResolvedValueOnce({ data: null, error: { code: "23505" } })
      .mockResolvedValueOnce({ data: { id: "new-id" }, error: null });
    await expect(
      createProperty({ status: "idle" }, form({ ...validForm, slug: "" })),
    ).rejects.toThrow("NEXT_REDIRECT:/admin/properties/new-id");
    expect(mocks.db.insert).toHaveBeenCalledTimes(2);
  });
});

describe("updateProperty", () => {
  it("returns errorNotFound for a foreign/deleted property", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: null, error: null });
    const state = await updateProperty(
      { status: "idle" },
      form({ ...validForm, property_id: propertyId }),
    );
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
    expect(mocks.db.update).not.toHaveBeenCalled();
  });

  it("maps 23505 on update to a slug field error", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null }) // getOwnProperty
      .mockResolvedValueOnce({
        data: null,
        error: { code: "23505" },
      }); // update
    const state = await updateProperty(
      { status: "idle" },
      form({ ...validForm, property_id: propertyId }),
    );
    expect(state).toEqual({
      status: "error",
      fieldErrors: { slug: ["errorSlugTaken"] },
    });
  });

  it("saves and returns success", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValueOnce({ data: { id: propertyId }, error: null });
    const state = await updateProperty(
      { status: "idle" },
      form({ ...validForm, property_id: propertyId, name: "Casa Luna" }),
    );
    expect(state.status).toBe("success");
    expect(mocks.db.update).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Casa Luna" }),
    );
  });

  it("refuses to clear the SSID while a wifi password is set", async () => {
    mocks.db.maybeSingle.mockResolvedValue({
      data: { ...propertyRow, wifi_secret_id: "sec-1" },
      error: null,
    });
    const state = await updateProperty(
      { status: "idle" },
      form({ ...validForm, property_id: propertyId, wifi_ssid: "" }),
    );
    expect(state.fieldErrors?.wifi_ssid).toEqual([
      "errorWifiSsidNeededForPassword",
    ]);
    expect(mocks.db.update).not.toHaveBeenCalled();
  });
});

describe("setWifiPassword / clearWifiPassword", () => {
  it("saves a password via rpc without returning it", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: propertyRow, error: null });
    const state = await setWifiPassword(
      { status: "idle" },
      form({ property_id: propertyId, password: "s3cret-pass" }),
    );
    expect(state).toEqual({ status: "success" });
    expect(mocks.rpc).toHaveBeenCalledWith("set_property_wifi_password", {
      p_property_id: propertyId,
      p_password: "s3cret-pass",
    });
    expect(JSON.stringify(state)).not.toContain("s3cret-pass");
  });

  it("rejects short passwords and missing SSID without calling rpc", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: propertyRow, error: null });
    let state = await setWifiPassword(
      { status: "idle" },
      form({ property_id: propertyId, password: "short" }),
    );
    expect(state.fieldErrors?.password).toEqual(["errorWifiPasswordInvalid"]);

    mocks.db.maybeSingle.mockResolvedValue({
      data: { ...propertyRow, wifi_ssid: null },
      error: null,
    });
    state = await setWifiPassword(
      { status: "idle" },
      form({ property_id: propertyId, password: "valid-pass-1" }),
    );
    expect(state.fieldErrors?.password).toEqual(["errorWifiNeedsSsid"]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("maps rpc 42501 to errorNotFound", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: propertyRow, error: null });
    mocks.rpc.mockResolvedValue({ error: { code: "42501" } });
    const state = await setWifiPassword(
      { status: "idle" },
      form({ property_id: propertyId, password: "valid-pass-1" }),
    );
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
  });

  it("clears the password via rpc with null", async () => {
    const state = await clearWifiPassword(
      { status: "idle" },
      form({ property_id: propertyId }),
    );
    expect(state).toEqual({ status: "success" });
    expect(mocks.rpc).toHaveBeenCalledWith("set_property_wifi_password", {
      p_property_id: propertyId,
      p_password: null,
    });
  });
});

describe("deleteProperty", () => {
  it("requires the exact property name as confirmation", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: propertyRow, error: null });
    const state = await deleteProperty(
      { status: "idle" },
      form({ property_id: propertyId, confirm_name: "wrong" }),
    );
    expect(state.fieldErrors?.confirmName).toEqual(["errorConfirmMismatch"]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("soft deletes via rpc and redirects to /admin", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: propertyRow, error: null });
    await expect(
      deleteProperty(
        { status: "idle" },
        form({ property_id: propertyId, confirm_name: "Casa Sol" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/admin");
    expect(mocks.rpc).toHaveBeenCalledWith("soft_delete_property", {
      p_property_id: propertyId,
    });
  });

  it("fails without changing data for a foreign property", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: null, error: null });
    const state = await deleteProperty(
      { status: "idle" },
      form({ property_id: propertyId, confirm_name: "Casa Sol" }),
    );
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
