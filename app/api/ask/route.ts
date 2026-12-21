import * as Sentry from "@sentry/nextjs";
import { getLocale, getTranslations } from "next-intl/server";
import { NextResponse, type NextRequest } from "next/server";

import { getGuestSession } from "@/lib/auth";
import { createRateLimiter } from "@/lib/rate-limit";
import { localeSchema } from "@/modules/i18n/schema";
import { askQuestion } from "@/modules/ai/ask";
import { encodeAskEvent, type AskEvent } from "@/modules/ai/ask-stream";
import { askRequestSchema } from "@/modules/ai/schema";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin) {
    let sameOrigin = false;
    try {
      sameOrigin = new URL(origin).origin === request.nextUrl.origin;
    } catch {
      sameOrigin = false;
    }
    if (!sameOrigin) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const parsed = askRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_format" }, { status: 400 });
  }
  const { slug, question, conversationId, sectionId } = parsed.data;

  // The question text must never be logged or sent to Sentry.
  const session = await getGuestSession(slug);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const rawLocale = await getLocale();
  const localeParsed = localeSchema.safeParse(rawLocale);
  const locale = localeParsed.success ? localeParsed.data : "en";
  const t = await getTranslations({ locale, namespace: "ask" });

  const limiter = createRateLimiter({
    prefix: "ask",
    limit: 20,
    window: "10 m",
  });
  const rate = await limiter.limit(session.sessionId);
  if (!rate.success) {
    return NextResponse.json(
      { error: "rate_limited", message: t("rateLimited") },
      {
        status: 429,
        headers: {
          "Retry-After": String(
            Math.max(1, Math.ceil((rate.reset - Date.now()) / 1000)),
          ),
        },
      },
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const emit = (event: AskEvent) => {
        if (closed) return;
        controller.enqueue(encoder.encode(encodeAskEvent(event)));
        if (event.type === "final" || event.type === "error") {
          closed = true;
          controller.close();
        }
      };
      try {
        await Sentry.startSpan({ name: "ask", op: "http.request" }, () =>
          askQuestion(
            {
              session,
              slug,
              locale,
              question,
              conversationId,
              sectionId,
            },
            emit,
          ),
        );
        closed = true;
        controller.close();
      } catch (error) {
        Sentry.captureException(error);
        emit({ type: "error", message: t("error") });
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
