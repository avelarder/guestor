import "server-only";

import OpenAI from "openai";

import { env } from "@/lib/env";

export const EMBEDDING_DIMENSIONS = 1536;

// One batched call per source. Returns null when no API key is configured
// so callers can still write chunks for full-text search.
export async function embedTexts(texts: string[]): Promise<number[][] | null> {
  if (texts.length === 0) return [];
  if (!env.OPENAI_API_KEY) return null;
  const client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  const response = await client.embeddings.create({
    model: env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small",
    dimensions: EMBEDDING_DIMENSIONS,
    input: texts,
  });
  return response.data
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.embedding);
}
