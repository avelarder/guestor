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
    // The query builder is thenable; list queries resolve through `then`.
    then: undefined as unknown,
    onFulfilled: undefined as unknown,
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
  return {
    db,
    listResult,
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

vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: vi.fn(() => ({ from: vi.fn(() => mocks.db) })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

import {
  createSection,
  deleteSection,
  reorderSections,
  updateSection,
} from "@/modules/sections/actions";

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const propertyId = "a0000000-0000-0000-0000-000000000010";
const sectionId = "a0000000-0000-0000-0000-000000000011";

const propertyRow = {
  id: propertyId,
  slug: "casa-1a2b",
  name: "Casa",
  address: null,
  city: null,
  lat: null,
  lng: null,
  timezone: "UTC",
  default_locale: "en",
  wifi_ssid: null,
  wifi_secret_id: null,
  checkin_time: null,
  checkout_time: null,
};

const sectionRow = {
  id: sectionId,
  property_id: propertyId,
  name: "Kitchen",
  icon: null,
  kind: "inside",
  position: 0,
};

const validForm = {
  property_id: propertyId,
  name: "Kitchen",
  kind: "inside",
  icon: "cooking-pot",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({
    userId: "u1",
    admin: { id: "u1", name: "A", phone: null },
  });
  mocks.rpc.mockResolvedValue({ error: null });
  mocks.listResult.data = [];
  mocks.listResult.error = null;
});

describe("createSection", () => {
  it("redirects unauthenticated callers before touching the DB", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("NEXT_REDIRECT:sign-in"));
    await expect(
      createSection({ status: "idle" }, form(validForm)),
    ).rejects.toThrow("NEXT_REDIRECT:sign-in");
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it("returns errorNotFound for a foreign/deleted property", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: null, error: null });
    const state = await createSection({ status: "idle" }, form(validForm));
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it("returns field errors on invalid input", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: propertyRow, error: null });
    const state = await createSection(
      { status: "idle" },
      form({ ...validForm, name: " ", icon: "bogus" }),
    );
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.name).toEqual(["errorNameRequired"]);
    expect(state.fieldErrors?.icon?.[0]).toBe("errorIconInvalid");
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it("inserts at the end of its kind and redirects", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: propertyRow, error: null });
    mocks.listResult.data = [
      { ...sectionRow, position: 0 },
      {
        ...sectionRow,
        id: "a0000000-0000-0000-0000-000000000012",
        position: 1,
      },
      {
        ...sectionRow,
        id: "a0000000-0000-0000-0000-000000000013",
        kind: "outside",
        position: 0,
      },
    ];
    mocks.db.single.mockResolvedValue({ data: { id: "new-id" }, error: null });
    const state = await createSection({ status: "idle" }, form(validForm));
    expect(state).toEqual({
      status: "success",
      redirectTo: `/admin/properties/${propertyId}/sections`,
    });
    expect(mocks.db.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        property_id: propertyId,
        name: "Kitchen",
        kind: "inside",
        icon: "cooking-pot",
        position: 2,
      }),
    );
  });

  it("returns errorSectionLimit when the property already has 50 sections", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: propertyRow, error: null });
    mocks.listResult.data = Array.from({ length: 50 }, (_, i) => ({
      ...sectionRow,
      id: `a0000000-0000-0000-0000-${String(i + 100).padStart(12, "0")}`,
      position: i,
    }));
    const state = await createSection({ status: "idle" }, form(validForm));
    expect(state).toEqual({
      status: "error",
      formError: "errorSectionLimit",
    });
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });
});

describe("updateSection", () => {
  it("returns errorNotFound for an unknown section", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const state = await updateSection(
      { status: "idle" },
      form({ ...validForm, section_id: sectionId }),
    );
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
    expect(mocks.db.update).not.toHaveBeenCalled();
  });

  it("moves a kind-changed section to the end of the new group", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null }) // property
      .mockResolvedValueOnce({ data: sectionRow, error: null }) // section
      .mockResolvedValueOnce({ data: { id: sectionId }, error: null }); // update
    mocks.listResult.data = [
      sectionRow,
      {
        ...sectionRow,
        id: "a0000000-0000-0000-0000-000000000013",
        kind: "outside",
        position: 4,
      },
    ];
    const state = await updateSection(
      { status: "idle" },
      form({ ...validForm, section_id: sectionId, kind: "outside" }),
    );
    expect(state.status).toBe("success");
    expect(mocks.db.update).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "outside", position: 5 }),
    );
  });

  it("keeps the position when the kind does not change", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValueOnce({ data: sectionRow, error: null })
      .mockResolvedValueOnce({ data: { id: sectionId }, error: null });
    const state = await updateSection(
      { status: "idle" },
      form({ ...validForm, section_id: sectionId, name: "Kitchen 2" }),
    );
    expect(state.status).toBe("success");
    expect(mocks.db.update).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Kitchen 2" }),
    );
    expect(mocks.db.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ position: expect.anything() }),
    );
  });
});

describe("deleteSection", () => {
  it("maps rpc 23503 to errorSectionNotEmpty", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: sectionRow, error: null });
    mocks.rpc.mockResolvedValue({ error: { code: "23503" } });
    const state = await deleteSection(
      { status: "idle" },
      form({ property_id: propertyId, section_id: sectionId }),
    );
    expect(state).toEqual({
      status: "error",
      formError: "errorSectionNotEmpty",
    });
    expect(mocks.rpc).toHaveBeenCalledWith("soft_delete_section", {
      p_section_id: sectionId,
    });
  });

  it("soft deletes and redirects to the sections page", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: sectionRow, error: null });
    const state = await deleteSection(
      { status: "idle" },
      form({ property_id: propertyId, section_id: sectionId }),
    );
    expect(state).toEqual({
      status: "idle",
      redirectTo: `/admin/properties/${propertyId}/sections`,
    });
  });

  it("fails without calling rpc for a foreign section", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: null, error: null });
    const state = await deleteSection(
      { status: "idle" },
      form({ property_id: propertyId, section_id: sectionId }),
    );
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("reorderSections", () => {
  const ids = [sectionId, "a0000000-0000-0000-0000-000000000012"];

  it("calls the rpc with the ordered ids", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: propertyRow, error: null });
    const state = await reorderSections(propertyId, ids);
    expect(state).toEqual({ status: "success" });
    expect(mocks.rpc).toHaveBeenCalledWith("reorder_sections", {
      p_property_id: propertyId,
      p_section_ids: ids,
    });
  });

  it("maps rpc 22023 to errorReorderInvalid", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: propertyRow, error: null });
    mocks.rpc.mockResolvedValue({ error: { code: "22023" } });
    const state = await reorderSections(propertyId, ids);
    expect(state).toEqual({
      status: "error",
      formError: "errorReorderInvalid",
    });
  });

  it("returns errorNotFound for a foreign property", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: null, error: null });
    const state = await reorderSections(propertyId, ids);
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed input without calling rpc", async () => {
    const state = await reorderSections("not-a-uuid", ["nope"]);
    expect(state).toEqual({
      status: "error",
      formError: "errorReorderInvalid",
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
