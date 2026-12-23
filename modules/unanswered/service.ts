import "server-only";

import * as Sentry from "@sentry/nextjs";

import { inngest, questionUnansweredEvent } from "@/lib/inngest/client";
import { logger } from "@/lib/telemetry";
import type { Locale } from "@/modules/i18n/schema";

import { findOpenDuplicate, insertUnanswered } from "./repo";

export function normalizeQuestion(question: string): string {
  return question.trim().toLowerCase().replace(/\s+/g, " ");
}

// Dedupes per stay on the normalized question, then logs and notifies. A
// failed inngest send is best effort (#29 re-reads the row anyway): warn +
// Sentry, never throw — the guest's stream is already done.
export async function recordUnansweredQuestion(input: {
  propertyId: string;
  stayId: string;
  question: string;
  locale: Locale;
}): Promise<string | null> {
  const normalized = normalizeQuestion(input.question);
  const existing = await findOpenDuplicate({
    propertyId: input.propertyId,
    stayId: input.stayId,
    normalized,
  });
  if (existing) return null;

  const unansweredId = await insertUnanswered({
    propertyId: input.propertyId,
    stayId: input.stayId,
    question: input.question,
    locale: input.locale,
  });
  try {
    await inngest.send(
      questionUnansweredEvent.create(
        {
          unansweredId,
          propertyId: input.propertyId,
          stayId: input.stayId,
        },
        { id: `question.unanswered-${unansweredId}` },
      ),
    );
  } catch (error) {
    logger.warn("question.unanswered send failed", { unansweredId, error });
    Sentry.captureMessage("question.unanswered send failed", {
      level: "warning",
      extra: {
        unansweredId,
        propertyId: input.propertyId,
        stayId: input.stayId,
      },
    });
  }
  return unansweredId;
}
