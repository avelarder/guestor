import { z } from "zod";

export type AdminProfile = {
  id: string;
  name: string | null;
  phone: string | null;
};

export const emailSchema = z.object({
  email: z.email("errorEmailInvalid"),
});

export const profileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "errorNameRequired")
    .max(100, "errorNameTooLong"),
  phone: z
    .string()
    .transform((value) => value.replace(/[\s\-.()]/g, ""))
    .transform((value) => (value === "" ? null : value))
    .refine(
      (value) => value === null || /^\+[1-9]\d{7,14}$/.test(value),
      "errorPhoneInvalid",
    ),
});

export type ProfileInput = z.infer<typeof profileSchema>;
