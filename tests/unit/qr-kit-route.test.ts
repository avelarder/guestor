import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  getOwnProperty: vi.fn(),
  getOwnWifiPassword: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => `t:${key}`),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ auth: { getUser: mocks.getUser } })),
}));

vi.mock("@/modules/properties/repo", () => ({
  getOwnProperty: mocks.getOwnProperty,
  getOwnWifiPassword: mocks.getOwnWifiPassword,
}));

vi.mock("next-intl/server", () => ({
  getTranslations: mocks.getTranslations,
}));

import { GET } from "@/app/admin/(protected)/properties/[id]/qr-kit/route";

const PROPERTY = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "casa-test",
  name: "Casa Test",
  defaultLocale: "de",
  wifiSsid: "CasaNet",
  hasWifiPassword: true,
};

function request(url: string) {
  return new NextRequest(`http://localhost${url}`);
}

function params() {
  return { params: Promise.resolve({ id: PROPERTY.id }) };
}

describe("GET /admin/properties/[id]/qr-kit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    mocks.getOwnProperty.mockResolvedValue(PROPERTY);
    mocks.getOwnWifiPassword.mockResolvedValue("secret-pw");
    mocks.getTranslations.mockResolvedValue((key: string) => `t:${key}`);
  });

  it("returns 400 for a missing or invalid format", async () => {
    for (const url of [
      `/admin/properties/${PROPERTY.id}/qr-kit`,
      `/admin/properties/${PROPERTY.id}/qr-kit?format=a5`,
    ]) {
      const response = await GET(request(url), params());
      expect(response.status).toBe(400);
    }
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it("returns 401 when there is no user", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    const response = await GET(
      request(`/admin/properties/${PROPERTY.id}/qr-kit?format=a4`),
      params(),
    );
    expect(response.status).toBe(401);
    expect(mocks.getOwnProperty).not.toHaveBeenCalled();
  });

  it("returns 404 when the property is not owned", async () => {
    mocks.getOwnProperty.mockResolvedValue(null);
    const response = await GET(
      request(`/admin/properties/${PROPERTY.id}/qr-kit?format=a4`),
      params(),
    );
    expect(response.status).toBe(404);
  });

  it.each(["a4", "a6"] as const)(
    "returns a PDF with the required headers for %s",
    async (format) => {
      const response = await GET(
        request(`/admin/properties/${PROPERTY.id}/qr-kit?format=${format}`),
        params(),
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("application/pdf");
      expect(response.headers.get("Content-Disposition")).toBe(
        `attachment; filename="casa-test-qr-kit-${format}.pdf"`,
      );
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      const body = new Uint8Array(await response.arrayBuffer());
      expect(new TextDecoder().decode(body.slice(0, 4))).toBe("%PDF");
      expect(mocks.getOwnWifiPassword).toHaveBeenCalledWith(PROPERTY.id);
    },
  );

  it("does not call the password RPC when the property has no SSID", async () => {
    mocks.getOwnProperty.mockResolvedValue({ ...PROPERTY, wifiSsid: null });
    const response = await GET(
      request(`/admin/properties/${PROPERTY.id}/qr-kit?format=a4`),
      params(),
    );
    expect(response.status).toBe(200);
    expect(mocks.getOwnWifiPassword).not.toHaveBeenCalled();
  });

  it("requests translations in the property default locale", async () => {
    await GET(
      request(`/admin/properties/${PROPERTY.id}/qr-kit?format=a4`),
      params(),
    );
    expect(mocks.getTranslations).toHaveBeenCalledWith({
      locale: "de",
      namespace: "qrKit",
    });
  });
});
