import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { isSentryDebugEnabled } from "@/lib/sentry";
import { ThrowButton } from "./throw-button";

// The root generateMetadata reads the locale cookie, so under
// cacheComponents this page needs a runtime marker to be allowed to render.
async function SentryDebugContent() {
  await connection();
  if (!isSentryDebugEnabled()) {
    notFound();
  }
  return (
    <>
      <h1 className="text-2xl font-semibold">Sentry debug</h1>
      <ThrowButton />
    </>
  );
}

export default function SentryDebugPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
      <Suspense fallback={null}>
        <SentryDebugContent />
      </Suspense>
    </main>
  );
}
