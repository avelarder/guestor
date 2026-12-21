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
  return {
    db,
    listResult,
    rpc: vi.fn(),
    captureMessage: vi.fn(),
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

vi.mock("@sentry/nextjs", () => ({
  captureException: vi.fn(),
  captureMessage: mocks.captureMessage,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

vi.mock("next-intl/server", () => ({
  getTranslations: async ({
    namespace,
  }: {
    locale?: string;
    namespace?: string;
  }) => {
    const catalog = (await import("../../messages/en.json")).default as Record<
      string,
      Record<string, unknown>
    >;
    const ns = namespace ? catalog[namespace] : catalog;
    return (key: string): string =>
      key
        .split(".")
        .reduce<unknown>(
          (node, part) => (node as Record<string, unknown>)[part],
          ns,
        ) as string;
  },
}));

import { inngest } from "@/lib/inngest/client";
import {
  applyKnowledgeTemplate,
  createKnowledgeItem,
  deleteKnowledgeItem,
  updateKnowledgeItem,
} from "@/modules/knowledge/actions";
import { createProperty } from "@/modules/properties/actions";

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const propertyId = "a0000000-0000-0000-0000-000000000010";
const itemId = "a0000000-0000-0000-0000-000000000020";
const sectionId = "a0000000-0000-0000-0000-000000000030";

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

const itemRow = {
  id: itemId,
  property_id: propertyId,
  section_id: null,
  type: "rule",
  title: "House rules",
  body_md: "No smoking.",
  data: {},
  schedule: null,
  visibility: "public",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const validForm = {
  property_id: propertyId,
  type: "rule",
  title: "House rules",
  body_md: "No smoking.",
  visibility: "public",
  section_id: "",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["x"] } as never);
  mocks.requireAdmin.mockResolvedValue({
    userId: "u1",
    admin: { id: "u1", name: "A", phone: null },
  });
  mocks.rpc.mockResolvedValue({ error: null });
  mocks.listResult.data = [];
  mocks.listResult.error = null;
});

describe("createKnowledgeItem", () => {
  it("redirects unauthenticated callers before touching the DB", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("NEXT_REDIRECT:sign-in"));
    await expect(
      createKnowledgeItem({ status: "idle" }, form(validForm)),
    ).rejects.toThrow("NEXT_REDIRECT:sign-in");
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it("returns errorNotFound for a foreign/deleted property", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: null, error: null });
    const state = await createKnowledgeItem(
      { status: "idle" },
      form(validForm),
    );
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it("returns errorItemLimit when the property already has 200 items", async () => {
    mocks.db.maybeSingle.mockResolvedValue({
      data: propertyRow,
      error: null,
    });
    mocks.listResult.data = Array.from({ length: 200 }, (_, i) => ({
      id: `a0000000-0000-0000-0000-${String(i + 100).padStart(12, "0")}`,
    }));
    const state = await createKnowledgeItem(
      { status: "idle" },
      form(validForm),
    );
    expect(state).toEqual({ status: "error", formError: "errorItemLimit" });
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it("returns a field error for a foreign or deleted section", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null }) // property
      .mockResolvedValueOnce({ data: null, error: null }); // section lookup
    const state = await createKnowledgeItem(
      { status: "idle" },
      form({ ...validForm, section_id: sectionId }),
    );
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.section_id).toEqual(["errorSectionInvalid"]);
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it("inserts the item and redirects to the list", async () => {
    mocks.db.maybeSingle.mockResolvedValue({
      data: propertyRow,
      error: null,
    });
    mocks.db.single.mockResolvedValue({
      data: { id: itemId },
      error: null,
    });
    const state = await createKnowledgeItem(
      { status: "idle" },
      form(validForm),
    );
    expect(state).toEqual({
      status: "success",
      redirectTo: `/admin/properties/${propertyId}/knowledge`,
    });
    expect(mocks.db.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        property_id: propertyId,
        type: "rule",
        title: "House rules",
        visibility: "public",
      }),
    );
    expect(inngest.send).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "knowledge.saved",
        data: { itemId, propertyId },
      }),
    );
  });

  it("still succeeds when the knowledge.saved send fails", async () => {
    mocks.db.maybeSingle.mockResolvedValue({
      data: propertyRow,
      error: null,
    });
    mocks.db.single.mockResolvedValue({
      data: { id: itemId },
      error: null,
    });
    vi.spyOn(inngest, "send").mockRejectedValue(new Error("inngest down"));
    const state = await createKnowledgeItem(
      { status: "idle" },
      form(validForm),
    );
    expect(state.status).toBe("success");
    expect(mocks.captureMessage).toHaveBeenCalledWith(
      "knowledge.saved send failed",
      expect.objectContaining({ level: "warning" }),
    );
  });

  it("returns field errors for invalid typed data", async () => {
    mocks.db.maybeSingle.mockResolvedValue({
      data: propertyRow,
      error: null,
    });
    const state = await createKnowledgeItem(
      { status: "idle" },
      form({
        ...validForm,
        type: "contact",
        "data.name": "Ana",
        "data.phone": "call me",
      }),
    );
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.["data.phone"]).toEqual(["errorPhoneInvalid"]);
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });
});

describe("updateKnowledgeItem", () => {
  it("returns errorNotFound for an unknown item", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const state = await updateKnowledgeItem(
      { status: "idle" },
      form({ ...validForm, item_id: itemId }),
    );
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
    expect(mocks.db.update).not.toHaveBeenCalled();
  });

  it("keeps the stored type and saves the fields", async () => {
    mocks.db.maybeSingle
      .mockResolvedValueOnce({ data: propertyRow, error: null }) // property
      .mockResolvedValueOnce({ data: itemRow, error: null }) // item
      .mockResolvedValueOnce({ data: { id: itemId }, error: null }); // update
    const state = await updateKnowledgeItem(
      { status: "idle" },
      form({
        ...validForm,
        item_id: itemId,
        type: "faq", // tampered: ignored, stored type wins
        title: "Updated rules",
      }),
    );
    expect(state.status).toBe("success");
    expect(mocks.db.update).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Updated rules", schedule: null }),
    );
    expect(inngest.send).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "knowledge.saved",
        data: { itemId, propertyId },
      }),
    );
  });
});

describe("deleteKnowledgeItem", () => {
  it("maps RPC 42501 to errorNotFound", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: itemRow, error: null });
    mocks.rpc.mockResolvedValue({ error: { code: "42501" } });
    const state = await deleteKnowledgeItem(
      { status: "idle" },
      form({ property_id: propertyId, item_id: itemId }),
    );
    expect(state).toEqual({ status: "error", formError: "errorNotFound" });
  });

  it("soft deletes and redirects to the list", async () => {
    mocks.db.maybeSingle.mockResolvedValue({ data: itemRow, error: null });
    const state = await deleteKnowledgeItem(
      { status: "idle" },
      form({ property_id: propertyId, item_id: itemId }),
    );
    expect(mocks.rpc).toHaveBeenCalledWith("soft_delete_knowledge_item", {
      p_item_id: itemId,
    });
    expect(inngest.send).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "knowledge.saved",
        data: { itemId, propertyId },
      }),
    );
    expect(state).toEqual({
      status: "idle",
      redirectTo: `/admin/properties/${propertyId}/knowledge`,
    });
  });
});

describe("applyKnowledgeTemplate", () => {
  const templateForm = () =>
    form({ property_id: propertyId, template: "apartment" });

  it("maps 23505 to errorTemplateNotEmpty", async () => {
    mocks.db.maybeSingle.mockResolvedValue({
      data: propertyRow,
      error: null,
    });
    mocks.rpc.mockResolvedValue({ error: { code: "23505" } });
    const state = await applyKnowledgeTemplate(
      { status: "idle" },
      templateForm(),
    );
    expect(state).toEqual({
      status: "error",
      formError: "errorTemplateNotEmpty",
    });
  });

  it("maps 54000 to errorSectionLimit", async () => {
    mocks.db.maybeSingle.mockResolvedValue({
      data: propertyRow,
      error: null,
    });
    mocks.rpc.mockResolvedValue({ error: { code: "54000" } });
    const state = await applyKnowledgeTemplate(
      { status: "idle" },
      templateForm(),
    );
    expect(state).toEqual({
      status: "error",
      formError: "errorSectionLimit",
    });
  });

  it("rejects an unknown template id", async () => {
    mocks.db.maybeSingle.mockResolvedValue({
      data: propertyRow,
      error: null,
    });
    const state = await applyKnowledgeTemplate(
      { status: "idle" },
      form({ property_id: propertyId, template: "castle" }),
    );
    expect(state).toEqual({
      status: "error",
      formError: "errorTemplateInvalid",
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("calls the RPC with the pack's sections and items", async () => {
    mocks.db.maybeSingle.mockResolvedValue({
      data: propertyRow,
      error: null,
    });
    const state = await applyKnowledgeTemplate(
      { status: "idle" },
      templateForm(),
    );
    expect(state.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith(
      "apply_knowledge_template",
      expect.objectContaining({
        p_property_id: propertyId,
        p_sections: expect.arrayContaining([
          expect.objectContaining({ key: "kitchen", kind: "inside" }),
        ]),
        p_items: expect.arrayContaining([
          expect.objectContaining({ type: "emergency" }),
        ]),
      }),
    );
  });

  it("sends one batched knowledge.saved event per created item", async () => {
    mocks.db.maybeSingle.mockResolvedValue({
      data: propertyRow,
      error: null,
    });
    mocks.listResult.data = [
      { id: itemId },
      { id: "a0000000-0000-0000-0000-000000000021" },
    ];
    const state = await applyKnowledgeTemplate(
      { status: "idle" },
      templateForm(),
    );
    expect(state.status).toBe("success");
    expect(inngest.send).toHaveBeenCalledWith([
      expect.objectContaining({
        name: "knowledge.saved",
        data: { itemId, propertyId },
      }),
      expect.objectContaining({
        name: "knowledge.saved",
        data: {
          itemId: "a0000000-0000-0000-0000-000000000021",
          propertyId,
        },
      }),
    ]);
  });
});

describe("createProperty with a template", () => {
  const propertyForm = () =>
    form({
      name: "Casa",
      slug: "",
      address: "",
      city: "",
      lat: "",
      lng: "",
      timezone: "UTC",
      default_locale: "en",
      checkin_time: "",
      checkout_time: "",
      wifi_ssid: "",
      template: "apartment",
    });

  it("redirects to the knowledge page when applying fails", async () => {
    mocks.db.single.mockResolvedValue({
      data: { id: propertyId },
      error: null,
    });
    mocks.db.maybeSingle.mockResolvedValue({
      data: propertyRow,
      error: null,
    });
    mocks.rpc.mockResolvedValue({ error: { code: "23505" } });
    await expect(
      createProperty({ status: "idle" }, propertyForm()),
    ).rejects.toThrow(
      `NEXT_REDIRECT:/admin/properties/${propertyId}/knowledge`,
    );
  });

  it("redirects to the edit page when applying succeeds", async () => {
    mocks.db.single.mockResolvedValue({
      data: { id: propertyId },
      error: null,
    });
    mocks.db.maybeSingle.mockResolvedValue({
      data: propertyRow,
      error: null,
    });
    await expect(
      createProperty({ status: "idle" }, propertyForm()),
    ).rejects.toThrow(`NEXT_REDIRECT:/admin/properties/${propertyId}`);
  });
});
