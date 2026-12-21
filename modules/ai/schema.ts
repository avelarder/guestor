import { z } from "zod";

export const mediaCaptionSchema = z.object({
  caption: z.string().max(200),
  tags: z.array(z.string().min(1).max(60)).max(10),
  visibleItems: z.array(z.string().min(1).max(60)).max(20),
});

export type MediaCaption = z.infer<typeof mediaCaptionSchema>;

export const askRequestSchema = z.object({
  slug: z.string().min(1),
  question: z.string().trim().min(1).max(500),
  conversationId: z.uuid().optional(),
  sectionId: z.uuid().optional(),
});

export type AskRequest = z.infer<typeof askRequestSchema>;

// Structured output for the model. `answer` is first so it streams first;
// `citations`/`media` are 1-based indices into the numbered context list.
// `confidence` stays a plain number here — the zod text-format helper
// rejects min/max — and range is enforced by `askAnswerCheckedSchema`.
export const askAnswerSchema = z.object({
  answer: z.string(),
  citations: z.array(z.number().int()),
  media: z.array(z.number().int()),
  confidence: z.number(),
  needs_host: z.boolean(),
});

export type AskAnswer = z.infer<typeof askAnswerSchema>;

export const askAnswerCheckedSchema = askAnswerSchema.extend({
  confidence: z.number().min(0).max(1),
});

export type CheckedAskAnswer = z.infer<typeof askAnswerCheckedSchema>;
