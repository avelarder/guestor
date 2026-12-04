import * as Sentry from "@sentry/nextjs";
import { getLocale } from "next-intl/server";
import { NextResponse, type NextRequest } from "next/server";

import {
  GUEST_SESSION_COOKIE,
  signGuestSession,
} from "@/lib/auth/guest-session";
import { localeSchema } from "@/modules/i18n/schema";
import { verifyStayCodeSchema } from "@/modules/stays/schema";
import { verifyStayCode } from "@/modules/stays/service";

function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip") ?? "unknown";
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin) {
    let sameOrigin = false;
    try {
      sameOrigin = new URL(origin).origin === request.nextUrl.origin;
    } catch {
      sameOrigin = false;
    }
    if (!sameOrigin) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const parsed = verifyStayCodeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_format" }, { status: 400 });
  }

  const rawLocale = await getLocale();
  const localeParsed = localeSchema.safeParse(rawLocale);

  // Codes, request bodies and tokens must never be logged or sent to Sentry.
  try {
    const result = await verifyStayCode({
      slug: parsed.data.slug,
      code: parsed.data.code,
      ip: clientIp(request),
      locale: localeParsed.success ? localeParsed.data : "en",
    });

    switch (result.type) {
      case "not_found":
        return NextResponse.json({ error: "not_found" }, { status: 404 });
      case "locked":
        return NextResponse.json(
          { error: "locked", retryAfter: result.retryAfter },
          {
            status: 429,
            headers: { "Retry-After": String(result.retryAfter) },
          },
        );
      case "invalid":
        return NextResponse.json(
          { error: "invalid_code", remaining: result.remaining },
          { status: 401 },
        );
      case "ok": {
        const token = await signGuestSession({
          propertyId: result.propertyId,
          stayId: result.stayId,
          sessionId: result.sessionId,
          expiresAt: result.expiresAt,
        });
        const response = NextResponse.json({ ok: true });
        response.cookies.set(GUEST_SESSION_COOKIE, token, {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          secure: process.env.NODE_ENV === "production",
          expires: new Date(result.expiresAt),
        });
        return response;
      }
    }
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
