import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const db = {
    select: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    order: vi.fn(),
    then: undefined as unknown,
  };
  db.select.mockImplementation(() => db);
  db.eq.mockImplementation(() => db);
  db.is.mockImplementation(() => db);
  db.order.mockImplementation(() => db);
  const listResult = { data: [] as unknown[] | null, error: null as unknown };
  (db as Record<string, unknown>).then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(listResult).then(resolve);
  return { db, listResult, from: vi.fn(() => db) };
});

vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: vi.fn(() => ({ from: mocks.from })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ from: mocks.from })),
}));

import { listGuestKnowledgeItems } from "@/modules/knowledge/repo";

const propertyId = "a0000000-0000-0000-0000-000000000010";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listResult.data = [];
  mocks.listResult.error = null;
});

describe("listGuestKnowledgeItems", () => {
  it("filters to public items when the stay is not verified", async () => {
    await listGuestKnowledgeItems(propertyId, { stayVerified: false });
    expect(mocks.from).toHaveBeenCalledWith("knowledge_items");
    expect(mocks.db.eq).toHaveBeenCalledWith("property_id", propertyId);
    expect(mocks.db.is).toHaveBeenCalledWith("deleted_at", null);
    expect(mocks.db.eq).toHaveBeenCalledWith("visibility", "public");
  });

  it("does not filter visibility when the stay is verified", async () => {
    await listGuestKnowledgeItems(propertyId, { stayVerified: true });
    expect(mocks.db.eq).toHaveBeenCalledWith("property_id", propertyId);
    expect(mocks.db.is).toHaveBeenCalledWith("deleted_at", null);
    expect(mocks.db.eq).not.toHaveBeenCalledWith("visibility", "public");
  });

  it("returns an empty list for a malformed property id without querying", async () => {
    await expect(
      listGuestKnowledgeItems("not-a-uuid", { stayVerified: true }),
    ).resolves.toEqual([]);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
