import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { env } from "./lib/env";
import { slugFromPathname } from "./modules/i18n/service";

const PUBLIC_ADMIN_PATHS = new Set([
  "/admin/sign-in",
  "/admin/auth/callback",
  "/admin/auth/sign-out",
]);

export async function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("x-property-slug");

  const slug = slugFromPathname(request.nextUrl.pathname);
  if (slug) headers.set("x-property-slug", slug);

  let response = NextResponse.next({ request: { headers } });

  const { pathname } = request.nextUrl;
  if (pathname !== "/admin" && !pathname.startsWith("/admin/")) {
    return response;
  }

  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request: { headers } });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const redirectWithCookies = (url: URL) => {
    const redirectResponse = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    return redirectResponse;
  };

  if (!user && !PUBLIC_ADMIN_PATHS.has(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/admin/sign-in";
    url.search = "";
    url.searchParams.set("next", pathname + request.nextUrl.search);
    return redirectWithCookies(url);
  }

  if (user && pathname === "/admin/sign-in") {
    const url = request.nextUrl.clone();
    url.pathname = "/admin";
    url.search = "";
    return redirectWithCookies(url);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*[.].*).*)"],
};
