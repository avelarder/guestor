import { z } from "zod";

const requiredString = z.string().min(1);
const requiredUrl = z.url();

const clientSchema = z.object({
  NEXT_PUBLIC_APP_URL: requiredUrl,
  NEXT_PUBLIC_SUPABASE_URL: requiredUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: requiredString,
});

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: requiredString,
  UPSTASH_REDIS_REST_URL: requiredUrl,
  UPSTASH_REDIS_REST_TOKEN: requiredString,
  GUEST_SESSION_SECRET: requiredString,
  STAY_CODE_PEPPER: requiredString,
});

const optionalSchema = z.object({
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_CHAT_MODEL: z.string().optional(),
  OPENAI_CLASSIFIER_MODEL: z.string().optional(),
  OPENAI_EMBEDDING_MODEL: z.string().optional(),
  OPENAI_VISION_MODEL: z.string().optional(),
  INNGEST_EVENT_KEY: z.string().optional(),
  INNGEST_SIGNING_KEY: z.string().optional(),
  INNGEST_DEV: z.string().optional(),
  MUX_TOKEN_ID: z.string().optional(),
  MUX_TOKEN_SECRET: z.string().optional(),
  MUX_WEBHOOK_SECRET: z.string().optional(),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_WHATSAPP_FROM: z.string().optional(),
  TWILIO_SMS_FROM: z.string().optional(),
  NEXT_PUBLIC_SENTRY_DSN: z.string().optional(),
  NEXT_PUBLIC_SENTRY_DEBUG: z.string().optional(),
  SENTRY_AUTH_TOKEN: z.string().optional(),
  SENTRY_ORG: z.string().optional(),
  SENTRY_PROJECT: z.string().optional(),
});

export type Env = z.infer<typeof clientSchema> &
  z.infer<typeof serverSchema> &
  z.infer<typeof optionalSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const merged =
    typeof window === "undefined"
      ? clientSchema.merge(serverSchema).merge(optionalSchema)
      : clientSchema.merge(optionalSchema);

  const result = merged.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${issues}`);
  }
  return result.data as Env;
}

function loadEnv(): Env {
  const skip = process.env.SKIP_ENV_VALIDATION;
  if (skip === "1" || skip === "true") {
    return process.env as unknown as Env;
  }
  return parseEnv({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    NEXT_PUBLIC_SENTRY_DEBUG: process.env.NEXT_PUBLIC_SENTRY_DEBUG,
    ...(typeof window === "undefined" ? process.env : {}),
  });
}

export const env = loadEnv();
