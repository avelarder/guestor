"use server";

import { cookies } from "next/headers";

import { LOCALE_COOKIE, localeSchema } from "./schema";

export async function setLocale(locale: unknown) {
  const parsed = localeSchema.safeParse(locale);
  if (!parsed.success) {
    return { error: "Unsupported locale" } as const;
  }

  const store = await cookies();
  store.set(LOCALE_COOKIE, parsed.data, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  return { error: null } as const;
}
