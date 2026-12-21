import "server-only";

import OpenAI from "openai";

import { env } from "@/lib/env";

import { buildWebInstructions, type AskLocation } from "./prompts";

export type WebCitation = {
  title: string;
  url: string;
};

const MAX_WEB_CITATIONS = 5;

function chatModel(): string {
  return env.OPENAI_CHAT_MODEL || "gpt-5-mini";
}

// Streams a plain-text web answer; url_citation annotations from the
// final response become the source list (deduped, http(s) only).
// The property name, address and guide content are never sent — the
// model cannot find the listing and repeat facts from it.
export async function streamWebAnswer(
  input: {
    question: string;
    locale: string;
    location: AskLocation;
    propertyFallback: boolean;
  },
  onDelta: (text: string) => void,
): Promise<{ answer: string; citations: WebCitation[] }> {
  const client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  const model = chatModel();

  const stream = client.responses.stream({
    model,
    instructions: buildWebInstructions({
      locale: input.locale,
      location: input.location,
      propertyFallback: input.propertyFallback,
    }),
    input: [{ role: "user" as const, content: input.question }],
    tools: [
      {
        type: "web_search" as const,
        search_context_size: "low" as const,
        user_location: {
          type: "approximate" as const,
          // Omitting city (not null) keeps the SDK's US fallback away;
          // timezone alone still grounds the answer.
          ...(input.location.city ? { city: input.location.city } : {}),
          timezone: input.location.timezone,
        },
      },
    ],
    // OpenAI rejects web_search with reasoning effort "minimal".
    ...(model.startsWith("gpt-5")
      ? { reasoning: { effort: "low" as const } }
      : {}),
  });

  let answer = "";
  for await (const event of stream) {
    if (event.type !== "response.output_text.delta") continue;
    answer += event.delta;
    onDelta(event.delta);
  }

  const response = await stream.finalResponse();
  const citations = new Map<string, WebCitation>();
  for (const item of response.output ?? []) {
    if (item.type !== "message") continue;
    for (const part of item.content) {
      if (part.type !== "output_text") continue;
      for (const annotation of part.annotations) {
        if (annotation.type !== "url_citation") continue;
        const url = annotation.url;
        if (citations.size >= MAX_WEB_CITATIONS) break;
        if (!/^https?:\/\//i.test(url) || citations.has(url)) continue;
        citations.set(url, { title: annotation.title, url });
      }
    }
  }

  return { answer, citations: [...citations.values()] };
}
