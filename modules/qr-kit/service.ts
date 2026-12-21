import "server-only";

import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import QRCode from "qrcode";

import { buildWifiQrPayload } from "../onboarding/wifi-qr";
import type { QrKitFormat } from "./schema";

export type QrKitTranslator = (
  key: string,
  values?: Record<string, string | number | Date>,
) => string;

export type QrKitPanel = {
  heading: string;
  payload: string;
  url?: string;
  ssid?: string;
  lines: string[];
};

export type QrKitContent = {
  title: string;
  app: QrKitPanel;
  wifi: QrKitPanel | null;
};

export function buildQrKitContent({
  appUrl,
  slug,
  propertyName,
  ssid,
  password,
  t,
}: {
  appUrl: string;
  slug: string;
  propertyName: string;
  ssid: string | null;
  password: string | null;
  t: QrKitTranslator;
}): QrKitContent {
  const url = new URL(`/${slug}`, appUrl).toString();
  return {
    title: propertyName,
    app: {
      heading: t("appHeading"),
      payload: url,
      url,
      lines: [t("appScan"), t("appCode")],
    },
    wifi: ssid
      ? {
          heading: t("wifiHeading"),
          payload: buildWifiQrPayload(ssid, password),
          ssid,
          lines: [
            t("wifiScan"),
            t("wifiNetwork", { ssid }),
            ...(password ? [] : [t("wifiOpen")]),
          ],
        }
      : null,
  };
}

// WinAnsi (cp1252): printable ASCII, the Latin-1 supplement (é ñ ü ß ç ã …)
// and the cp1252 punctuation block. Anything else (emoji, CJK, other
// scripts) cannot be encoded by the standard Helvetica font and becomes ?.
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

const winAnsiExtra = new Set([...WIN_ANSI_EXTRA].map((c) => c.codePointAt(0)!));

export function toWinAnsi(text: string): string {
  let result = "";
  // for...of iterates code points, so a surrogate pair is one character.
  for (const char of text) {
    const cp = char.codePointAt(0)!;
    if (
      (cp >= 0x20 && cp <= 0x7e) ||
      (cp >= 0xa0 && cp <= 0xff) ||
      winAnsiExtra.has(cp)
    ) {
      result += char;
    } else {
      result += "?";
    }
  }
  return result;
}

const MM = 72 / 25.4;

const PAGE_SIZES: Record<QrKitFormat, [number, number]> = {
  a4: [595.28, 841.89],
  a6: [297.64, 419.53],
};

type TypeScale = {
  margin: number;
  title: number;
  heading: number;
  body: number;
  small: number;
  qrMm: number;
};

const SCALES: Record<QrKitFormat, TypeScale> = {
  a4: { margin: 48, title: 26, heading: 16, body: 12, small: 10, qrMm: 70 },
  a6: { margin: 14, title: 13, heading: 10, body: 9, small: 9, qrMm: 36 },
};

function wrapText(
  font: PDFFont,
  text: string,
  size: number,
  maxWidth: number,
): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function fitSize(
  font: PDFFont,
  text: string,
  baseSize: number,
  maxWidth: number,
  minSize: number,
): number {
  let size = baseSize;
  while (size > minSize && font.widthOfTextAtSize(text, size) > maxWidth) {
    size -= 0.5;
  }
  return size;
}

// 4-module quiet zone on every side, per the QR spec.
const QUIET_MODULES = 4;

function drawQr(
  page: PDFPage,
  payload: string,
  centerX: number,
  topY: number,
  targetSize: number,
): number {
  const qr = QRCode.create(payload, { errorCorrectionLevel: "M" });
  const matrix = qr.modules;
  const n = matrix.size;
  const cell = targetSize / (n + QUIET_MODULES * 2);
  const x0 = centerX - targetSize / 2;
  const y0 = topY - targetSize;
  page.drawRectangle({
    x: x0,
    y: y0,
    width: targetSize,
    height: targetSize,
    color: rgb(1, 1, 1),
  });
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (matrix.get(col, row)) {
        page.drawRectangle({
          x: x0 + (col + QUIET_MODULES) * cell,
          y: y0 + targetSize - (row + QUIET_MODULES + 1) * cell,
          width: cell,
          height: cell,
          color: rgb(0, 0, 0),
        });
      }
    }
  }
  return targetSize;
}

export async function renderQrKitPdf(
  content: QrKitContent,
  format: QrKitFormat,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const [width, height] = PAGE_SIZES[format];
  const scale = SCALES[format];
  const page = doc.addPage([width, height]);
  const maxWidth = width - scale.margin * 2;
  const black = rgb(0, 0, 0);
  let cursor = height - scale.margin;

  const drawTextBlock = (
    text: string,
    f: PDFFont,
    size: number,
    opts: { center?: boolean; gapAfter?: number } = {},
  ) => {
    const safe = toWinAnsi(text);
    const lines = wrapText(f, safe, size, maxWidth);
    for (const line of lines) {
      const w = f.widthOfTextAtSize(line, size);
      cursor -= size;
      page.drawText(line, {
        x: opts.center ? (width - w) / 2 : scale.margin,
        y: cursor,
        size,
        font: f,
        color: black,
      });
      cursor -= size * 0.25;
    }
    cursor -= opts.gapAfter ?? size * 0.6;
  };

  const drawPanel = (panel: QrKitPanel) => {
    cursor -= scale.heading;
    const heading = toWinAnsi(panel.heading);
    page.drawText(heading, {
      x: (width - bold.widthOfTextAtSize(heading, scale.heading)) / 2,
      y: cursor,
      size: scale.heading,
      font: bold,
      color: black,
    });
    cursor -= scale.heading * 0.5;
    cursor -= 6;
    const qrSize = scale.qrMm * MM;
    drawQr(page, panel.payload, width / 2, cursor, qrSize);
    cursor -= qrSize + 6;
    for (const line of panel.lines) {
      drawTextBlock(line, font, scale.body, { center: true, gapAfter: 2 });
    }
    if (panel.url) {
      const safe = toWinAnsi(panel.url);
      const size = fitSize(font, safe, scale.body, maxWidth, scale.small);
      cursor -= size;
      page.drawText(safe, {
        x: (width - font.widthOfTextAtSize(safe, size)) / 2,
        y: cursor,
        size,
        font,
        color: black,
      });
      cursor -= size * 0.9;
    }
    cursor -= 10;
  };

  const panels = content.wifi ? [content.app, content.wifi] : [content.app];
  const single = panels.length === 1;

  // Title.
  const title = toWinAnsi(content.title);
  const titleSize = fitSize(bold, title, scale.title, maxWidth, scale.small);
  const titleLines = wrapText(bold, title, titleSize, maxWidth);
  for (const line of titleLines) {
    cursor -= titleSize;
    page.drawText(line, {
      x: (width - bold.widthOfTextAtSize(line, titleSize)) / 2,
      y: cursor,
      size: titleSize,
      font: bold,
      color: black,
    });
    cursor -= titleSize * 0.3;
  }
  cursor -= 12;

  if (single) {
    // Without a Wi-Fi panel, vertically center the app panel roughly.
    const estimated = scale.qrMm * MM + scale.heading * 2 + 90;
    cursor -= Math.max(0, (cursor - scale.margin - estimated) / 2);
  }

  for (const panel of panels) {
    drawPanel(panel);
    cursor -= 6;
  }

  return doc.save();
}
