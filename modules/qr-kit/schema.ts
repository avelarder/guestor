import { z } from "zod";

export const qrKitFormatSchema = z.enum(["a4", "a6"]);

export type QrKitFormat = z.infer<typeof qrKitFormatSchema>;
