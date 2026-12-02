import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { slugFromPathname } from "./modules/i18n/service";

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("x-property-slug");

  const slug = slugFromPathname(request.nextUrl.pathname);
  if (slug) headers.set("x-property-slug", slug);

  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
