import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import {
  buildQrKitContent,
  renderQrKitPdf,
  toWinAnsi,
} from "@/modules/qr-kit/service";

const t = (key: string, values?: Record<string, string | number | Date>) =>
  values?.ssid ? `${key}:${values.ssid}` : `t:${key}`;

const BASE = {
  appUrl: "https://example.com",
  slug: "casa-sol-7k2m",
  propertyName: "Casa Sol",
  ssid: "CasaSolNet",
  password: "s3cret;pw",
  t,
};

describe("buildQrKitContent", () => {
  it("builds the app payload and URL for the slug", () => {
    const content = buildQrKitContent(BASE);
    expect(content.app.payload).toBe("https://example.com/casa-sol-7k2m");
    expect(content.app.url).toBe("https://example.com/casa-sol-7k2m");
  });

  it("builds a WPA Wi-Fi payload", () => {
    const content = buildQrKitContent(BASE);
    expect(content.wifi?.payload).toBe(
      "WIFI:T:WPA;S:CasaSolNet;P:s3cret\\;pw;;",
    );
    expect(content.wifi?.ssid).toBe("CasaSolNet");
  });

  it("uses nopass and the open-network line without a password", () => {
    const content = buildQrKitContent({ ...BASE, password: null });
    expect(content.wifi?.payload).toBe("WIFI:T:nopass;S:CasaSolNet;;");
    expect(content.wifi?.lines).toContain("t:wifiOpen");
  });

  it("omits the open-network line when a password is set", () => {
    const content = buildQrKitContent(BASE);
    expect(content.wifi?.lines).not.toContain("t:wifiOpen");
  });

  it("returns wifi null without an SSID", () => {
    const content = buildQrKitContent({ ...BASE, ssid: null });
    expect(content.wifi).toBeNull();
  });

  it("takes all strings from the passed translator", () => {
    const content = buildQrKitContent(BASE);
    expect(content.app.heading).toBe("t:appHeading");
    expect(content.app.lines).toEqual(["t:appScan", "t:appCode"]);
    expect(content.wifi?.heading).toBe("t:wifiHeading");
    expect(content.wifi?.lines).toContain("wifiNetwork:CasaSolNet");
  });
});

describe("toWinAnsi", () => {
  it("keeps Latin-1 characters", () => {
    expect(toWinAnsi("Café ñandú über straße ça ão")).toBe(
      "Café ñandú über straße ça ão",
    );
  });

  it("replaces emoji and CJK with one ? per code point", () => {
    expect(toWinAnsi("Casa 🌞")).toBe("Casa ?");
    expect(toWinAnsi("中 Casa")).toBe("? Casa");
  });
});

describe("renderQrKitPdf", () => {
  it("renders a single A4 page", async () => {
    const pdf = await renderQrKitPdf(buildQrKitContent(BASE), "a4");
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBeCloseTo(595.28, 2);
    expect(height).toBeCloseTo(841.89, 2);
  });

  it("renders a single A6 page", async () => {
    const pdf = await renderQrKitPdf(buildQrKitContent(BASE), "a6");
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBeCloseTo(297.64, 2);
    expect(height).toBeCloseTo(419.53, 2);
  });

  it("renders without a Wi-Fi panel", async () => {
    const pdf = await renderQrKitPdf(
      buildQrKitContent({ ...BASE, ssid: null }),
      "a4",
    );
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(1);
  });

  it("renders when the property name contains emoji", async () => {
    const pdf = await renderQrKitPdf(
      buildQrKitContent({ ...BASE, propertyName: "Casa 🌞 Sol" }),
      "a6",
    );
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(1);
  });
});
