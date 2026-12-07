import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { env } from "@/lib/env";

// requireAdmin() runs in Server Components where cookie writes are swallowed,
// so a disabled account's session must be cleared in a Route Handler instead.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;

  const target = new URL("/admin/sign-in", env.NEXT_PUBLIC_APP_URL);
  if (searchParams.get("error") === "account_disabled") {
    target.searchParams.set("error", "account_disabled");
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

  await supabase.auth.signOut();

  const response = NextResponse.redirect(target);
  for (const { name, value, options } of cookiesToSet) {
    response.cookies.set(name, value, options);
  }
  return response;
}
