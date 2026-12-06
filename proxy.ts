import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import {
  GUEST_SESSION_COOKIE,
  verifyGuestSession,
} from "./lib/auth/guest-session";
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
    if (!slug) {
      // api/admin/debug/_next and extension paths: no guest guard, so the
      // verify route's own Set-Cookie is never raced by a delete here.
      return response;
    }
    // Guest guard: cheap JWT check only. Server components re-validate the
    // session against the DB via getGuestSession on every request.
    const token = request.cookies.get(GUEST_SESSION_COOKIE)?.value;
    let hasValidSession = false;
    if (token) {
      try {
        hasValidSession = (await verifyGuestSession(token)) !== null;
      } catch {
        hasValidSession = false;
      }
      if (!hasValidSession) {
        response.cookies.delete(GUEST_SESSION_COOKIE);
      }
    }

    if (pathname !== `/${slug}` && !hasValidSession) {
      const url = request.nextUrl.clone();
      url.pathname = `/${slug}`;
      url.search = "";
      const redirectResponse = NextResponse.redirect(url);
      if (token && !hasValidSession) {
        redirectResponse.cookies.delete(GUEST_SESSION_COOKIE);
      }
      return redirectResponse;
    }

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

  // Disabled (soft-deleted) admins are signed out before render so layouts
  // never need to redirect. requireAdmin stays as a backstop. The target is
  // public, so this cannot loop.
  if (user && !PUBLIC_ADMIN_PATHS.has(pathname)) {
    const { data: admin } = await supabase
      .from("admins")
      .select("deleted_at")
      .eq("id", user.id)
      .maybeSingle();
    if (!admin || admin.deleted_at) {
      const url = request.nextUrl.clone();
      url.pathname = "/admin/auth/sign-out";
      url.search = "";
      url.searchParams.set("error", "account_disabled");
      return redirectWithCookies(url);
    }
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
