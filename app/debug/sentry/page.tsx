import { notFound } from "next/navigation";

import { isSentryDebugEnabled } from "@/lib/sentry";
import { ThrowButton } from "./throw-button";

export default function SentryDebugPage() {
  if (!isSentryDebugEnabled()) {
    notFound();
  }
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold">Sentry debug</h1>
      <ThrowButton />
    </main>
  );
}
