import { z } from "zod";

export const mediaCaptionSchema = z.object({
  caption: z.string().max(200),
  tags: z.array(z.string().min(1).max(60)).max(10),
  visibleItems: z.array(z.string().min(1).max(60)).max(20),
});

export type MediaCaption = z.infer<typeof mediaCaptionSchema>;
