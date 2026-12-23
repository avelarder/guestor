import type { GalleryItem } from "@/modules/media/schema";

export type GuideCitation = {
  sourceType: "item" | "media";
  sourceId: string;
  title: string;
  href: string;
};

export type WebCitation = { sourceType: "web"; title: string; url: string };

export type AskCitation = GuideCitation | WebCitation;

export type AskEvent =
  | { type: "start"; conversationId: string }
  | { type: "delta"; text: string }
  // The guide answer is replaced by a web answer: the client clears the
  // answer text streamed so far.
  | { type: "reset" }
  | {
      type: "final";
      answer: string;
      citations: AskCitation[];
      media: GalleryItem[];
      confidence: number | null;
      needsHost: boolean;
      mode: "ai" | "search" | "web" | "smalltalk";
    }
  | { type: "error"; message: string };

// One NDJSON line per event.
export function encodeAskEvent(event: AskEvent): string {
  return `${JSON.stringify(event)}\n`;
}

// Reads the string value of the top-level "answer" key from a partial JSON
// document (the accumulated structured-output stream). Returns the decoded
// text so far, or null when the answer has not started yet. A trailing
// incomplete escape ("\" or a short "\u12") is dropped before decoding.
export function extractPartialAnswer(buffer: string): string | null {
  const match = /"answer"\s*:\s*"/.exec(buffer);
  if (!match) return null;
  let raw = buffer.slice(match.index + match[0].length);

  // Cut at the closing quote, skipping escaped characters.
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i];
    if (char === "\\") {
      i += 1;
      continue;
    }
    if (char === '"') {
      raw = raw.slice(0, i);
      break;
    }
  }

  // An odd run of trailing backslashes means the last escape is unfinished.
  const trailing = /(\\+)$/.exec(raw);
  if (trailing && trailing[1]!.length % 2 === 1) {
    raw = raw.slice(0, -1);
  }
  // A partial \uXXXX escape cannot be decoded yet.
  const unicode = /\\u[0-9a-fA-F]{0,3}$/.exec(raw);
  if (unicode) raw = raw.slice(0, unicode.index);

  try {
    return JSON.parse(`"${raw}"`);
  } catch {
    return null;
  }
}
