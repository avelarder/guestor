import { describe, expect, it } from "vitest";

import {
  buildItemDocument,
  buildMediaDocument,
  chunkDocument,
  hashContent,
} from "@/modules/ai/indexing";
import type { KnowledgeItem, KnowledgeType } from "@/modules/knowledge/types";

function item(overrides: Partial<KnowledgeItem> = {}): KnowledgeItem {
  return {
    id: "a0000000-0000-0000-0000-000000000020",
    propertyId: "a0000000-0000-0000-0000-000000000010",
    sectionId: "a0000000-0000-0000-0000-000000000011",
    type: "faq",
    title: "Wifi",
    bodyMd: "The password is on the fridge.",
    data: {},
    schedule: null,
    visibility: "public",
    checkinEssential: false,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("buildItemDocument", () => {
  it("prefixes with the section name", () => {
    const doc = buildItemDocument(item(), "Kitchen", "en");
    expect(doc.prefix).toBe("Kitchen › Wifi");
  });

  it("falls back to the title without a section", () => {
    const doc = buildItemDocument(item({ sectionId: null }), null, "en");
    expect(doc.prefix).toBe("Wifi");
  });

  it("includes the markdown body", () => {
    const doc = buildItemDocument(item(), "Kitchen", "en");
    expect(doc.body).toContain("The password is on the fridge.");
  });

  const cases: [KnowledgeType, Record<string, unknown>, string[]][] = [
    [
      "instruction",
      { steps: ["Open the lid", "Press start"] },
      ["1. Open the lid", "2. Press start"],
    ],
    [
      "item_location",
      { item: "Beach towels", location: "Bathroom shelf" },
      ["Item: Beach towels", "Location: Bathroom shelf"],
    ],
    [
      "appliance",
      {
        name: "Dishwasher",
        brand: "Bosch",
        model: "SPS",
        manual_url: "https://example.com/manual.pdf",
      },
      [
        "Appliance: Dishwasher",
        "Brand: Bosch",
        "Model: SPS",
        "Manual: https://example.com/manual.pdf",
      ],
    ],
    [
      "contact",
      {
        name: "Ana",
        role: "Cleaner",
        phone: "+34123456",
        email: "ana@test.local",
        url: "https://example.com",
      },
      [
        "Contact: Ana",
        "Role: Cleaner",
        "Phone: +34123456",
        "Email: ana@test.local",
        "URL: https://example.com",
      ],
    ],
    [
      "emergency",
      { phone: "112", address: "Calle Mayor 1" },
      ["Phone: 112", "Address: Calle Mayor 1"],
    ],
    ["rule", {}, []],
    ["faq", {}, []],
  ];

  it.each(cases)("includes typed data for %s", (type, data, expected) => {
    const doc = buildItemDocument(
      item({ type, data, bodyMd: "Body text." }),
      null,
      "en",
    );
    for (const line of expected) {
      expect(doc.body).toContain(line);
    }
  });

  it("includes the formatted schedule", () => {
    const doc = buildItemDocument(
      item({
        type: "schedule",
        data: {},
        schedule: { freq: "weekly", by_day: ["MO", "FR"], times: ["09:00"] },
      }),
      null,
      "en",
    );
    expect(doc.body).toContain("Schedule:");
    expect(doc.body).toContain("09:00");
    expect(doc.body).toContain("Mon");
    expect(doc.body).toContain("Fri");
  });

  it("is deterministic", () => {
    const input = item({
      type: "contact",
      data: { name: "Ana", phone: "+34123456" },
    });
    expect(buildItemDocument(input, "Kitchen", "en")).toEqual(
      buildItemDocument(input, "Kitchen", "en"),
    );
  });
});

describe("buildMediaDocument", () => {
  const media = {
    kind: "image" as const,
    caption: "A bright pool",
    alt: "The pool at noon",
    aiTags: ["pool", "sunny"],
    aiVisibleItems: ["lounger", "parasol"],
  };

  it("prefixes Photo with the section name", () => {
    const doc = buildMediaDocument(media, "Garden");
    expect(doc.prefix).toBe("Garden › Photo");
    expect(doc.body).toContain("A bright pool");
    expect(doc.body).toContain("Alt: The pool at noon");
    expect(doc.body).toContain("Tags: pool, sunny");
    expect(doc.body).toContain("Visible items: lounger, parasol");
  });

  it("labels videos as Video", () => {
    expect(
      buildMediaDocument({ ...media, kind: "video" }, "Garden").prefix,
    ).toBe("Garden › Video");
  });
});

describe("chunkDocument", () => {
  it("returns the prefix alone for an empty body", () => {
    expect(chunkDocument({ prefix: "Wifi", body: "   " })).toEqual(["Wifi"]);
  });

  it("keeps a short document in one prefixed chunk", () => {
    const chunks = chunkDocument({ prefix: "Wifi", body: "Short body." });
    expect(chunks).toEqual(["Wifi\n\nShort body."]);
  });

  it("splits at paragraph boundaries and prefixes every chunk", () => {
    const paragraph = "a".repeat(30);
    const body = [paragraph, paragraph, paragraph].join("\n\n");
    const chunks = chunkDocument({ prefix: "P", body }, 40);
    expect(chunks).toHaveLength(3);
    for (const chunk of chunks) {
      expect(chunk.startsWith("P\n\n")).toBe(true);
      expect(chunk.slice(3).length).toBeLessThanOrEqual(40);
      expect(chunk).toBe(`P\n\n${paragraph}`);
    }
  });

  it("packs several paragraphs into one chunk when they fit", () => {
    const body = ["one", "two", "three"].join("\n\n");
    const chunks = chunkDocument({ prefix: "P", body }, 40);
    expect(chunks).toEqual([`P\n\n${body}`]);
  });

  it("splits a long paragraph at sentence boundaries", () => {
    const sentence = `${"word ".repeat(8)}end.`;
    const body = `${sentence} ${sentence} ${sentence}`;
    const chunks = chunkDocument({ prefix: "P", body }, 100);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.startsWith("P\n\n")).toBe(true);
      const text = chunk.slice(3);
      expect(text.length).toBeLessThanOrEqual(100);
      expect(text.trim().endsWith(".")).toBe(true);
    }
    expect(chunks.join(" ").replace(/\n\n/g, " ")).toContain("end.");
  });

  it("splits a sentence without punctuation at word boundaries", () => {
    const body = "word ".repeat(60).trim();
    const chunks = chunkDocument({ prefix: "P", body }, 100);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      const text = chunk.slice(3);
      expect(text.length).toBeLessThanOrEqual(100);
      expect(text).not.toContain("  ");
      for (const piece of text.split(" ")) {
        expect(piece).toBe("word");
      }
    }
  });

  it("hard-splits a single over-long word", () => {
    const body = "x".repeat(250);
    const chunks = chunkDocument({ prefix: "P", body }, 100);
    expect(chunks).toEqual([
      "P\n\n" + "x".repeat(100),
      "P\n\n" + "x".repeat(100),
      "P\n\n" + "x".repeat(50),
    ]);
  });

  it("keeps the prefix even when it leaves little room", () => {
    const chunks = chunkDocument({ prefix: "Long prefix", body: "hi" }, 10);
    expect(chunks).toEqual(["Long prefix\n\nhi"]);
  });

  it("is deterministic", () => {
    const body = `${"a".repeat(50)}\n\n${"b ".repeat(60)}`;
    expect(chunkDocument({ prefix: "P", body }, 80)).toEqual(
      chunkDocument({ prefix: "P", body }, 80),
    );
  });
});

describe("hashContent", () => {
  it("returns a stable sha256 hex", () => {
    expect(hashContent("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(hashContent("abc")).toBe(hashContent("abc"));
    expect(hashContent("abc")).not.toBe(hashContent("abd"));
  });
});
