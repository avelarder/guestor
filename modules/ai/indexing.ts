import { createHash } from "node:crypto";

import type { MediaKind } from "@/modules/media/schema";
import type { KnowledgeItem } from "@/modules/knowledge/types";

import { formatSchedule } from "@/modules/knowledge/schema";

export const MAX_CHUNK_BODY_CHARS = 2000;

export type IndexDocument = {
  prefix: string;
  body: string;
};

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

// Short English labels keep chunks searchable regardless of the property
// locale; only schedule weekday names are localized via formatSchedule.
function typedDataLines(item: KnowledgeItem): string[] {
  const data = item.data;
  switch (item.type) {
    case "instruction": {
      const steps = Array.isArray(data.steps) ? data.steps : [];
      return steps
        .map((step) => text(step))
        .filter((step): step is string => step !== null)
        .map((step, index) => `${index + 1}. ${step}`);
    }
    case "item_location": {
      const lines: string[] = [];
      const name = text(data.item);
      const location = text(data.location);
      if (name) lines.push(`Item: ${name}`);
      if (location) lines.push(`Location: ${location}`);
      return lines;
    }
    case "appliance": {
      const lines: string[] = [];
      const name = text(data.name);
      const brand = text(data.brand);
      const model = text(data.model);
      const manual = text(data.manual_url);
      if (name) lines.push(`Appliance: ${name}`);
      if (brand) lines.push(`Brand: ${brand}`);
      if (model) lines.push(`Model: ${model}`);
      if (manual) lines.push(`Manual: ${manual}`);
      return lines;
    }
    case "contact": {
      const lines: string[] = [];
      const name = text(data.name);
      const role = text(data.role);
      const phone = text(data.phone);
      const email = text(data.email);
      const url = text(data.url);
      if (name) lines.push(`Contact: ${name}`);
      if (role) lines.push(`Role: ${role}`);
      if (phone) lines.push(`Phone: ${phone}`);
      if (email) lines.push(`Email: ${email}`);
      if (url) lines.push(`URL: ${url}`);
      return lines;
    }
    case "emergency": {
      const lines: string[] = [];
      const phone = text(data.phone);
      const address = text(data.address);
      if (phone) lines.push(`Phone: ${phone}`);
      if (address) lines.push(`Address: ${address}`);
      return lines;
    }
    default:
      return [];
  }
}

// The document a knowledge item is indexed as. The prefix starts every
// chunk; the body combines body_md, the typed data fields and the
// formatted schedule.
export function buildItemDocument(
  item: KnowledgeItem,
  sectionName: string | null,
  locale: string,
): IndexDocument {
  const prefix = sectionName ? `${sectionName} › ${item.title}` : item.title;
  const parts: string[] = [];
  const bodyMd = item.bodyMd.trim();
  if (bodyMd) parts.push(bodyMd);
  const dataLines = typedDataLines(item);
  if (dataLines.length > 0) parts.push(dataLines.join("\n"));
  if (item.schedule) {
    parts.push(`Schedule: ${formatSchedule(item.schedule, locale)}`);
  }
  return { prefix, body: parts.join("\n\n") };
}

// Media chunks use the approved caption and alt plus the AI tags and
// visible items — never the raw ai_caption.
export function buildMediaDocument(
  media: {
    kind: MediaKind;
    caption: string | null;
    alt: string | null;
    aiTags: string[];
    aiVisibleItems: string[];
  },
  sectionName: string | null,
): IndexDocument {
  const label = media.kind === "video" ? "Video" : "Photo";
  const prefix = sectionName ? `${sectionName} › ${label}` : label;
  const lines: string[] = [];
  const caption = media.caption?.trim();
  const alt = media.alt?.trim();
  if (caption) lines.push(caption);
  if (alt) lines.push(`Alt: ${alt}`);
  if (media.aiTags.length > 0) lines.push(`Tags: ${media.aiTags.join(", ")}`);
  if (media.aiVisibleItems.length > 0) {
    lines.push(`Visible items: ${media.aiVisibleItems.join(", ")}`);
  }
  return { prefix, body: lines.join("\n\n") };
}

function hardSplit(text: string, maxChars: number): string[] {
  const pieces: string[] = [];
  for (let start = 0; start < text.length; start += maxChars) {
    pieces.push(text.slice(start, start + maxChars));
  }
  return pieces;
}

// One unit of body text plus the separator that joins it to the previous
// unit ("\n\n" between paragraphs, " " between sentences and words, ""
// between the parts of a hard-split word).
type BodyUnit = { text: string; joiner: string };

function splitWords(text: string, maxChars: number): BodyUnit[] {
  const words = text.split(/\s+/).filter((word) => word.length > 0);
  const units: BodyUnit[] = [];
  let current = "";
  const flush = () => {
    if (current !== "") {
      units.push({ text: current, joiner: " " });
      current = "";
    }
  };
  for (const word of words) {
    if (word.length > maxChars) {
      flush();
      const parts = hardSplit(word, maxChars);
      parts.forEach((part, index) => {
        units.push({ text: part, joiner: index === 0 ? " " : "" });
      });
      continue;
    }
    const candidate = current === "" ? word : `${current} ${word}`;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      flush();
      current = word;
    }
  }
  flush();
  return units;
}

function splitSentences(text: string, maxChars: number): BodyUnit[] {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
  const units: BodyUnit[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= maxChars) {
      units.push({ text: sentence, joiner: " " });
    } else {
      units.push(...splitWords(sentence, maxChars));
    }
  }
  return units;
}

function splitBody(body: string, maxChars: number): BodyUnit[] {
  const units: BodyUnit[] = [];
  const paragraphs = body
    .split(/\n\s*\n+/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);
  for (const paragraph of paragraphs) {
    const pieces =
      paragraph.length <= maxChars
        ? [{ text: paragraph, joiner: " " }]
        : splitSentences(paragraph, maxChars);
    // The first piece of a paragraph keeps the blank line as its joiner.
    pieces[0] = { text: pieces[0]!.text, joiner: "\n\n" };
    units.push(...pieces);
  }
  return units;
}

// Splits a document into chunks of at most `maxChars` of body, each
// prefixed with `prefix`. Paragraphs are the preferred boundary, then
// sentences, then words; a single over-long word is hard-split. Adjacent
// pieces are packed greedily into the same chunk.
export function chunkDocument(
  document: IndexDocument,
  maxChars = MAX_CHUNK_BODY_CHARS,
): string[] {
  const units = splitBody(document.body, maxChars);
  if (units.length === 0) return [document.prefix];

  const chunks: string[] = [];
  let current = "";
  for (const unit of units) {
    const candidate =
      current === "" ? unit.text : `${current}${unit.joiner}${unit.text}`;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      chunks.push(current);
      current = unit.text;
    }
  }
  if (current !== "") chunks.push(current);
  return chunks.map((body) => `${document.prefix}\n\n${body}`);
}

export function hashContent(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}
