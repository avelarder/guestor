import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { safeNext } from "@/lib/auth";
import { env } from "@/lib/env";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  const invalidUrl = new URL("/admin/sign-in", env.NEXT_PUBLIC_APP_URL);
  invalidUrl.searchParams.set("error", "link_invalid");

  if (searchParams.get("error") || !code) {
    return NextResponse.redirect(invalidUrl);
  }

  const cookiesToSet: {
    name: string;
    value: string;
    options?: Parameters<NextResponse["cookies"]["set"]>[2];
  }[] = [];
  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookies) {
          cookiesToSet.push(...cookies);
        },
      },
    },
  );

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  const response = NextResponse.redirect(
    error ? invalidUrl : new URL(next, env.NEXT_PUBLIC_APP_URL),
  );
  if (!error) {
    for (const { name, value, options } of cookiesToSet) {
      response.cookies.set(name, value, options);
    }
  }
  return response;
}
