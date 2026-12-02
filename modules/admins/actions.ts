"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireAdmin, safeNext } from "@/lib/auth";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

import { updateOwnProfile } from "./repo";
import { emailSchema, profileSchema } from "./schema";

export type SignInFormState = {
  status: "idle" | "error" | "sent";
  fieldErrors?: { email?: string[] };
  formError?: string;
};

export type ProfileFormState = {
  status: "idle" | "error" | "success";
  fieldErrors?: { name?: string[]; phone?: string[] };
  formError?: string;
};

function callbackUrl(next: string): string {
  return `${env.NEXT_PUBLIC_APP_URL}/admin/auth/callback?next=${encodeURIComponent(next)}`;
}

export async function requestMagicLink(
  _prev: SignInFormState,
  formData: FormData,
): Promise<SignInFormState> {
  const parsed = emailSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return {
      status: "error",
      fieldErrors: { email: ["errorEmailInvalid"] },
    };
  }

  const nextParam = formData.get("next");
  const next = safeNext(typeof nextParam === "string" ? nextParam : null);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: callbackUrl(next),
    },
  });
  if (error) {
    return { status: "error", formError: "errorMagicLinkFailed" };
  }
  return { status: "sent" };
}

export async function signInWithGoogle(formData: FormData): Promise<void> {
  const nextParam = formData.get("next");
  const next = safeNext(typeof nextParam === "string" ? nextParam : null);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callbackUrl(next) },
  });
  if (error || !data.url) {
    redirect("/admin/sign-in?error=oauth_failed");
  }
  redirect(data.url);
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/sign-in");
}

export async function updateProfile(
  _prev: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const { userId } = await requireAdmin();

  const parsed = profileSchema.safeParse({
    name: formData.get("name"),
    phone: formData.get("phone") ?? "",
  });
  if (!parsed.success) {
    const { fieldErrors } = z.flattenError(parsed.error);
    return {
      status: "error",
      fieldErrors: { name: fieldErrors.name, phone: fieldErrors.phone },
    };
  }

  try {
    await updateOwnProfile(userId, parsed.data);
  } catch {
    return { status: "error", formError: "errorUpdateFailed" };
  }
  revalidatePath("/admin");
  return { status: "success" };
}
