import "server-only";

import QRCode from "qrcode";

// WIFI: payload per the ZXing Wi-Fi QR convention. \, ;, ,, : and " are
// backslash-escaped in SSID and password. `nopass` is used for open
// networks; hidden/WEP variants are out of scope (issue #17).
function escapeField(value: string): string {
  return value.replace(/([\\;,:"])/g, "\\$1");
}

export function buildWifiQrPayload(
  ssid: string,
  password: string | null,
): string {
  const type = password ? "WPA" : "nopass";
  const passwordPart = password ? `;P:${escapeField(password)}` : "";
  return `WIFI:T:${type};S:${escapeField(ssid)}${passwordPart};;`;
}

export async function renderWifiQrSvg(payload: string): Promise<string> {
  return QRCode.toString(payload, { type: "svg", margin: 2 });
}
