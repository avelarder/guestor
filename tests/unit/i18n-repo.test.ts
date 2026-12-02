import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDefaultLocaleBySlug } from "@/modules/i18n/repo";

const { createServiceRoleClient, from, select, eq, maybeSingle } = vi.hoisted(
  () => {
    const maybeSingle = vi.fn();
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ select }));
    const createServiceRoleClient = vi.fn(() => ({ from }));
    return { createServiceRoleClient, from, select, eq, maybeSingle };
  },
);

vi.mock("@/lib/supabase/service-role", () => ({ createServiceRoleClient }));

describe("getDefaultLocaleBySlug", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("selects only default_locale filtered by slug", async () => {
    maybeSingle.mockResolvedValue({
      data: { default_locale: "de" },
      error: null,
    });
    await expect(getDefaultLocaleBySlug("casa-sol")).resolves.toBe("de");
    expect(from).toHaveBeenCalledWith("properties");
    expect(select).toHaveBeenCalledWith("default_locale");
    expect(eq).toHaveBeenCalledWith("slug", "casa-sol");
    expect(maybeSingle).toHaveBeenCalled();
  });

  it("returns null when the slug is not found", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(getDefaultLocaleBySlug("missing")).resolves.toBeNull();
  });

  it("returns null when Supabase returns an error", async () => {
    maybeSingle.mockResolvedValue({
      data: null,
      error: { message: "boom" },
    });
    await expect(getDefaultLocaleBySlug("casa-sol")).resolves.toBeNull();
  });

  it("returns null when the client throws", async () => {
    createServiceRoleClient.mockImplementationOnce(() => {
      throw new Error("missing env");
    });
    await expect(getDefaultLocaleBySlug("casa-sol")).resolves.toBeNull();
  });
});
