import { connection } from "next/server";

import { isSentryDebugEnabled } from "@/lib/sentry";

export async function GET() {
  if (!isSentryDebugEnabled()) {
    return new Response(null, { status: 404 });
  }
  await connection();
  throw new Error("Sentry server test");
}
