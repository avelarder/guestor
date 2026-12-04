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
    then: undefined as unknown,
  };
  db.select.mockImplementation(() => db);
  db.insert.mockImplementation(() => db);
  db.update.mockImplementation(() => db);
  db.eq.mockImplementation(() => db);
  db.is.mockImplementation(() => db);
  db.order.mockImplementation(() => db);
  const listResult = { data: [] as unknown[] | null, error: null as unknown };
  (db as Record<string, unknown>).then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(listResult).then(resolve);
  const counter = { value: 0 };
  return {
    db,
    listResult,
    counter,
    rpc: vi.fn(),
    requireAdmin: vi.fn(async () => ({
      userId: "u1",
      admin: { id: "u1", name: "A", phone: null },
    })),
    revalidatePath: vi.fn(),
    generateStayCode: vi.fn(() => String(counter.value++).padStart(6, "0")),
    hashStayCode: vi.fn(
      (propertyId: string, code: string) => `hash-${propertyId}-${code}`,
    ),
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

vi.mock("@/lib/crypto", () => ({
  generateStayCode: mocks.generateStayCode,
  hashStayCode: mocks.hashStayCode,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
  refresh: vi.fn(),
}));

import {
  createStay,
  regenerateStayCode,
  revokeStay,
} from "@/modules/stays/actions";

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const propertyId = "a0000000-0000-0000-0000-000000000010";
const stayId = "a0000000-0000-0000-0000-000000000020";

const propertyRow = {
  id: propertyId,
  slug: "casa-1a2b",
  name: "Casa",
  address: null,
  city: null,
  lat: null,
  lng: null,
  timezone: "Europe/Madrid",
  default_locale: "en",
  wifi_ssid: null,
  wifi_secret_id: null,
  checkin_time: null,
  checkout_time: null,
};

const stayRow = {
  id: stayId,
  property_id: propertyId,
  check_in: "2027-01-10T14:00:00Z",
  check_out: "2027-01-14T10:00:00Z",
  guest_name: "Ana",
  guest_phone: "+34600123456",
  status: "active",
};

const validForm = {
  property_id: propertyId,
  check_in: "2027-01-10",
  check_out: "2027-01-14",
  guest_name: "Ana",
  guest_phone: "+34 600-12-34-56",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.counter.value = 0;
  mocks.requireAdmin.mockResolvedValue({
    userId: "u1",
    admin: { id: "u1", name: "A", phone: null },
  });
  mocks.db.select.mockImplementation(() => mocks.db);
  mocks.db.insert.mockImplementation(() => mocks.db);
  mocks.db.update.mockImplementation(() => mocks.db);
  mocks.db.eq.mockImplementation(() => mocks.db);
  mocks.db.is.mockImplementation(() => mocks.db);
  mocks.db.order.mockImplementation(() => mocks.db);
  (mocks.db as Record<string, unknown>).then = (
    resolve: (v: unknown) => unknown,
  ) => Promise.resolve(mocks.listResult).then(resolve);
  mocks.listResult.data = [];
  mocks.db.maybeSingle.mockResolvedValue({ data: propertyRow, error: null });
  mocks.db.single.mockResolvedValue({ data: { id: stayId }, error: null });
  mocks.rpc.mockResolvedValue({ data: stayId, error: null });
});

describe("createStay", () => {
  it("redirects unauthenticated callers before touching the DB", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("NEXT_REDIRECT:sign-in"));
    await expect(
      createStay({ status: "idle" }, form(validForm)),
    ).rejects.toThrow("NEXT_REDIRECT:sign-in");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns errorNotFound for a foreign/deleted property", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: null, error: null });
    const state = await createStay({ status: "idle" }, form(validForm));
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns field errors and does not call the RPC for invalid input", async () => {
    const state = await createStay(
      { status: "idle" },
      form({ ...validForm, check_out: "2027-01-10" }),
    );
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.check_out).toEqual(["errorCheckOutAfterCheckIn"]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("passes the hash (not the code) to the RPC and returns the code", async () => {
    const state = await createStay({ status: "idle" }, form(validForm));
    expect(state.status).toBe("success");
    expect(state.code).toMatch(/^\d{6}$/);
    expect(state.stayId).toBe(stayId);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "create_stay",
      expect.objectContaining({
        p_property_id: propertyId,
        p_check_in: "2027-01-10",
        p_check_out: "2027-01-14",
        p_guest_name: "Ana",
        p_guest_phone: "+34600123456",
        p_code_hash: `hash-${propertyId}-000000`,
      }),
    );
    const args = mocks.rpc.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(args).not.toHaveProperty("p_code");
  });

  it("retries on 23505 with a new code and succeeds", async () => {
    mocks.rpc
      .mockResolvedValueOnce({ data: null, error: { code: "23505" } })
      .mockResolvedValueOnce({ data: stayId, error: null });
    const state = await createStay({ status: "idle" }, form(validForm));
    expect(state.status).toBe("success");
    expect(state.code).toBe("000001");
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });

  it("shows a form error after 5 collisions", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "23505" } });
    const state = await createStay({ status: "idle" }, form(validForm));
    expect(state).toEqual({
      status: "error",
      formError: "errorCodeCollision",
    });
    expect(mocks.rpc).toHaveBeenCalledTimes(5);
    expect(mocks.generateStayCode).toHaveBeenCalledTimes(5);
  });

  it("maps 42501 to errorNotFound and 22023 to a form error", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "42501" },
    });
    let state = await createStay({ status: "idle" }, form(validForm));
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });

    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "22023" },
    });
    state = await createStay({ status: "idle" }, form(validForm));
    expect(state).toEqual({ status: "error", formError: "errorStayInvalid" });
  });
});

describe("regenerateStayCode", () => {
  const regenForm = { property_id: propertyId, stay_id: stayId };

  it("returns a new code on success", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValueOnce({ data: stayRow, error: null });
    const state = await regenerateStayCode({ status: "idle" }, form(regenForm));
    expect(state.status).toBe("success");
    expect(state.code).toMatch(/^\d{6}$/);
    expect(mocks.rpc).toHaveBeenCalledWith("regenerate_stay_code", {
      p_stay_id: stayId,
      p_code_hash: `hash-${propertyId}-000000`,
    });
  });

  it("returns errorNotFound for an unknown stay", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const state = await regenerateStayCode({ status: "idle" }, form(regenForm));
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("maps 22023 to a form error", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValueOnce({ data: stayRow, error: null });
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "22023" } });
    const state = await regenerateStayCode({ status: "idle" }, form(regenForm));
    expect(state).toEqual({ status: "error", formError: "errorStayInvalid" });
  });
});

describe("revokeStay", () => {
  const revokeForm = { property_id: propertyId, stay_id: stayId };

  it("calls the RPC and reports success", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValueOnce({ data: stayRow, error: null });
    const state = await revokeStay({ status: "idle" }, form(revokeForm));
    expect(state.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("revoke_stay", {
      p_stay_id: stayId,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      `/admin/properties/${propertyId}/stays`,
    );
  });

  it("maps 42501 to errorNotFound", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValueOnce({ data: stayRow, error: null });
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    const state = await revokeStay({ status: "idle" }, form(revokeForm));
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
  });
});
