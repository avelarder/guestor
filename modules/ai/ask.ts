import "server-only";

import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";

import * as Sentry from "@sentry/nextjs";
import { getTranslations } from "next-intl/server";

import type { GuestSession } from "@/lib/auth";
import { env } from "@/lib/env";
import { logger } from "@/lib/telemetry";
import type { Locale } from "@/modules/i18n/schema";
import { buildGalleryItems } from "@/modules/media/service";
import type { GalleryItem } from "@/modules/media/schema";
import { getGuestSection } from "@/modules/sections/repo";
import { recordUnansweredQuestion } from "@/modules/unanswered/service";

import {
  extractPartialAnswer,
  type AskCitation,
  type GuideCitation,
  type AskEvent,
} from "./ask-stream";
import { classifyQuestion, isSmalltalk } from "./classify";
import { embedTexts } from "./embeddings";
import { buildAskContextMessage, buildAskInstructions } from "./prompts";
import {
  getAskLocation,
  getOrCreateAiConversation,
  insertMessage,
  listAskMedia,
  listChunkSourceRefs,
  listRecentMessages,
  matchKnowledgeChunks,
  type MatchedChunk,
} from "./repo";
import { askAnswerCheckedSchema, askAnswerSchema } from "./schema";
import { streamWebAnswer } from "./web";

const MAX_MEDIA = 3;
const SEARCH_CITATIONS = 3;

type Emit = (event: AskEvent) => void;

export class InvalidAskAnswerError extends Error {
  constructor() {
    super("ask output failed schema validation");
    this.name = "InvalidAskAnswerError";
  }
}

function chatModel(): string {
  return env.OPENAI_CHAT_MODEL || "gpt-5-mini";
}

function citationHref(
  slug: string,
  ref: { sourceType: "item" | "media"; sectionId: string | null },
): string {
  if (ref.sourceType === "media" || ref.sectionId) {
    return `/${slug}/sections/${ref.sectionId}`;
  }
  return `/${slug}/general`;
}

// Maps the retrieved chunks plus their source rows to citation view
// models. Chunks whose source row is gone are dropped.
async function resolveCitations(input: {
  slug: string;
  propertyId: string;
  chunks: MatchedChunk[];
}): Promise<{
  citations: Map<string, GuideCitation>;
  refs: Awaited<ReturnType<typeof listChunkSourceRefs>>;
}> {
  const refs = await listChunkSourceRefs({
    propertyId: input.propertyId,
    itemIds: [
      ...new Set(
        input.chunks
          .filter((c) => c.sourceType === "item")
          .map((c) => c.sourceId),
      ),
    ],
    mediaIds: [
      ...new Set(
        input.chunks
          .filter((c) => c.sourceType === "media")
          .map((c) => c.sourceId),
      ),
    ],
  });

  const citations = new Map<string, GuideCitation>();
  for (const chunk of input.chunks) {
    const key = `${chunk.sourceType}:${chunk.sourceId}`;
    if (citations.has(key)) continue;
    const ref = refs.get(key);
    if (!ref) continue;
    citations.set(key, {
      sourceType: chunk.sourceType,
      sourceId: chunk.sourceId,
      title: ref.title ?? ref.sectionName ?? "",
      href: citationHref(input.slug, ref),
    });
  }
  return { citations, refs };
}

// Resolves the media chunks the model selected (and only those) to gallery
// items — published, same property, capped at MAX_MEDIA.
async function resolveMedia(input: {
  propertyId: string;
  chunks: MatchedChunk[];
}): Promise<GalleryItem[]> {
  const mediaIds = [
    ...new Set(
      input.chunks
        .filter((c) => c.sourceType === "media")
        .map((c) => c.sourceId),
    ),
  ];
  const rows = await listAskMedia({
    propertyId: input.propertyId,
    mediaIds,
  });
  const items = await buildGalleryItems(rows);
  return items.slice(0, MAX_MEDIA);
}

async function storeAssistantMessage(input: {
  propertyId: string;
  conversationId: string;
  answer: string;
  citations: AskCitation[];
  mediaIds: string[];
  confidence: number | null;
}): Promise<void> {
  await insertMessage({
    propertyId: input.propertyId,
    conversationId: input.conversationId,
    role: "assistant",
    content: input.answer,
    citations: input.citations as unknown as never,
    mediaIds: input.mediaIds,
    confidence: input.confidence,
  });
}

export async function askQuestion(
  input: {
    session: GuestSession;
    slug: string;
    locale: Locale;
    question: string;
    conversationId?: string;
    sectionId?: string;
  },
  emit: Emit,
): Promise<void> {
  const { session, slug } = input;
  const t = await getTranslations({ locale: input.locale, namespace: "ask" });
  const startedAt = Date.now();
  const mode = env.OPENAI_API_KEY ? "ai" : "search";

  const conversation = await getOrCreateAiConversation({
    stayId: session.stayId,
    propertyId: session.propertyId,
    conversationId: input.conversationId,
  });
  emit({ type: "start", conversationId: conversation.id });

  // Escalated answers are logged for the host after the final event is
  // out. Ids only in the log; a failure never emits an error event.
  const recordUnanswered = async () => {
    try {
      await recordUnansweredQuestion({
        propertyId: session.propertyId,
        stayId: session.stayId,
        question: input.question,
        locale: input.locale,
      });
    } catch (error) {
      logger.warn("unanswered record failed", {
        propertyId: session.propertyId,
        stayId: session.stayId,
        error,
      });
      Sentry.captureException(error);
    }
  };

  const storeGuestMessage = () =>
    insertMessage({
      propertyId: session.propertyId,
      conversationId: conversation.id,
      role: "guest",
      content: input.question,
    });

  // Smalltalk gets a canned localized reply: no retrieval, no model call.
  // Only when a key is configured — search-only mode stays as in #20.
  const emitSmalltalk = async () => {
    const answer = t("smalltalk");
    emit({ type: "delta", text: answer });
    emit({
      type: "final",
      answer,
      citations: [],
      media: [],
      confidence: null,
      needsHost: false,
      mode: "smalltalk",
    });
    await storeAssistantMessage({
      propertyId: session.propertyId,
      conversationId: conversation.id,
      answer,
      citations: [],
      mediaIds: [],
      confidence: null,
    });
  };

  if (env.OPENAI_API_KEY && isSmalltalk(input.question)) {
    await storeGuestMessage();
    await emitSmalltalk();
    return;
  }

  // History loads before the guest message is stored so the current
  // question is not sent to the model twice.
  const [section, history, embeddings, location] = await Promise.all([
    input.sectionId
      ? getGuestSection(session.propertyId, input.sectionId)
      : Promise.resolve(null),
    listRecentMessages({
      conversationId: conversation.id,
      propertyId: session.propertyId,
      limit: 6,
    }),
    // No key → search-only mode: no embeddings call at all.
    env.OPENAI_API_KEY ? embedTexts([input.question]) : Promise.resolve(null),
    getAskLocation(session.propertyId),
  ]);

  await storeGuestMessage();

  const sectionName = section?.name ?? null;
  const query = sectionName
    ? `${sectionName} ${input.question}`
    : input.question;
  const queryEmbedding = embeddings?.[0] ?? null;

  // Classification runs in parallel with retrieval so property answers
  // keep their first-token budget.
  const [chunks, category] = await Promise.all([
    matchKnowledgeChunks({
      propertyId: session.propertyId,
      query,
      queryEmbedding,
      includeStayOnly: true,
      limit: 6,
    }),
    env.OPENAI_API_KEY
      ? classifyQuestion({ question: input.question, history })
      : Promise.resolve("property" as const),
  ]);
  logger.info("ask.category", { category });

  // The web call never receives the property name, address or guide
  // content — grounding is city, rounded coordinates and timezone only.
  const runWebAnswer = async (input_: {
    propertyFallback: boolean;
    needsHost: boolean;
  }) => {
    const lat =
      location.lat !== null ? Math.round(location.lat * 100) / 100 : null;
    const lng =
      location.lng !== null ? Math.round(location.lng * 100) / 100 : null;
    try {
      const { answer, citations } = await streamWebAnswer(
        {
          question: input.question,
          locale: input.locale,
          location: { ...location, lat, lng },
          propertyFallback: input_.propertyFallback,
        },
        (text) => emit({ type: "delta", text }),
      );
      const webCitations: AskCitation[] = citations.map((citation) => ({
        sourceType: "web" as const,
        title: citation.title,
        url: citation.url,
      }));
      await storeAssistantMessage({
        propertyId: session.propertyId,
        conversationId: conversation.id,
        answer,
        citations: webCitations,
        mediaIds: [],
        confidence: null,
      });
      emit({
        type: "final",
        answer,
        citations: webCitations,
        media: [],
        confidence: null,
        needsHost: input_.needsHost,
        mode: "web",
      });
      logger.info("ask.total_ms", { ms: Date.now() - startedAt });
      if (input_.needsHost) await recordUnanswered();
    } catch (error) {
      Sentry.captureException(error);
      emit({ type: "error", message: t("error") });
    }
  };

  if (category === "smalltalk") {
    await emitSmalltalk();
    return;
  }

  if (category === "general") {
    await runWebAnswer({ propertyFallback: false, needsHost: false });
    return;
  }

  if (chunks.length === 0 && env.OPENAI_API_KEY) {
    // property/local with no guide facts → web fallback (#21). No guide
    // delta was emitted, so no reset is needed.
    await runWebAnswer({
      propertyFallback: category === "property",
      needsHost: category === "property",
    });
    return;
  }

  if (chunks.length === 0) {
    const answer = t("notFound");
    emit({ type: "delta", text: answer });
    emit({
      type: "final",
      answer,
      citations: [],
      media: [],
      confidence: 0,
      needsHost: true,
      mode,
    });
    await storeAssistantMessage({
      propertyId: session.propertyId,
      conversationId: conversation.id,
      answer,
      citations: [],
      mediaIds: [],
      confidence: 0,
    });
    await recordUnanswered();
    return;
  }

  const { citations } = await resolveCitations({
    slug,
    propertyId: session.propertyId,
    chunks,
  });
  const citationList = [...citations.values()];

  // Search-only mode: no key configured, so no model call — full-text
  // results only.
  if (!env.OPENAI_API_KEY) {
    const answer = t("searchIntro");
    const top = citationList.slice(0, SEARCH_CITATIONS);
    const media = await resolveMedia({
      propertyId: session.propertyId,
      chunks,
    });
    emit({ type: "delta", text: answer });
    emit({
      type: "final",
      answer,
      citations: top,
      media,
      confidence: null,
      needsHost: false,
      mode: "search",
    });
    await storeAssistantMessage({
      propertyId: session.propertyId,
      conversationId: conversation.id,
      answer,
      citations: top,
      mediaIds: media.map((item) => item.id),
      confidence: null,
    });
    return;
  }

  const client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  const instructions = buildAskInstructions({
    locale: input.locale,
    sectionName,
  });
  const contextMessage = buildAskContextMessage(chunks);
  const model = chatModel();

  const stream = client.responses.stream({
    model,
    instructions,
    input: [
      ...history
        .filter((message) => message.role !== "host")
        .map((message) => ({
          role:
            message.role === "assistant"
              ? ("assistant" as const)
              : ("user" as const),
          content: message.content,
        })),
      { role: "user" as const, content: contextMessage },
      { role: "user" as const, content: input.question },
    ],
    text: { format: zodTextFormat(askAnswerSchema, "ask_answer") },
    ...(model.startsWith("gpt-5")
      ? { reasoning: { effort: "minimal" as const } }
      : {}),
  });

  let buffer = "";
  let emittedLength = 0;
  let firstTokenLogged = false;
  for await (const event of stream) {
    if (event.type !== "response.output_text.delta") continue;
    buffer += event.delta;
    const partial = extractPartialAnswer(buffer);
    if (partial === null || partial.length <= emittedLength) continue;
    if (!firstTokenLogged) {
      firstTokenLogged = true;
      logger.info("ask.first_token_ms", { ms: Date.now() - startedAt });
    }
    emit({ type: "delta", text: partial.slice(emittedLength) });
    emittedLength = partial.length;
  }

  const response = await stream.finalResponse();
  let output: unknown = response.output_parsed;
  if (output === undefined || output === null) {
    try {
      output = JSON.parse(buffer);
    } catch {
      output = null;
    }
  }
  const parsed = askAnswerCheckedSchema.safeParse(output);
  if (!parsed.success) {
    const error = new InvalidAskAnswerError();
    Sentry.captureException(error);
    emit({ type: "error", message: t("error") });
    return;
  }
  const answer = parsed.data;

  // The model cites by 1-based context index; only indices that point at a
  // retrieved chunk are honoured.
  const citedChunks = answer.citations
    .map((index) => chunks[index - 1])
    .filter((chunk): chunk is MatchedChunk => chunk !== undefined);
  const finalCitations = [
    ...new Map(
      citedChunks
        .map((chunk) => citations.get(`${chunk.sourceType}:${chunk.sourceId}`))
        .filter((c): c is GuideCitation => c !== undefined)
        .map((c) => [`${c.sourceType}:${c.sourceId}`, c]),
    ).values(),
  ];

  // A guide answer with no valid citations and low confidence has no
  // facts behind it — fall back to the web (#21 §9 step 5). A cited
  // answer is never replaced, whatever the confidence.
  if (finalCitations.length === 0 && answer.confidence < 0.6) {
    if (emittedLength > 0) emit({ type: "reset" });
    await runWebAnswer({
      propertyFallback: category === "property",
      needsHost: category === "property",
    });
    return;
  }

  // Media come from the union of the model's `media` selection and the
  // media chunks it cited — deduped, capped at MAX_MEDIA in resolveMedia.
  const mediaChunks = [
    ...new Map(
      [...answer.media, ...answer.citations]
        .map((index) => chunks[index - 1])
        .filter(
          (chunk): chunk is MatchedChunk =>
            chunk !== undefined && chunk.sourceType === "media",
        )
        .map((chunk) => [chunk.sourceId, chunk]),
    ).values(),
  ];
  const media = await resolveMedia({
    propertyId: session.propertyId,
    chunks: mediaChunks,
  });

  await storeAssistantMessage({
    propertyId: session.propertyId,
    conversationId: conversation.id,
    answer: answer.answer,
    citations: finalCitations,
    mediaIds: media.map((item) => item.id),
    confidence: answer.confidence,
  });

  // Low confidence escalates to the host even when the cited answer is
  // kept (#22): the server owns the single flag the client renders.
  const needsHost = answer.needs_host || answer.confidence < 0.6;
  emit({
    type: "final",
    answer: answer.answer,
    citations: finalCitations,
    media,
    confidence: answer.confidence,
    needsHost,
    mode: "ai",
  });
  logger.info("ask.total_ms", { ms: Date.now() - startedAt });
  if (needsHost) await recordUnanswered();
}
