"use client";

import { lazy, Suspense } from "react";

import type { StayCodeFormLabels } from "./stay-code-form";

// React.lazy keeps the form's chunk out of the page's client-reference
// manifest, so it is only fetched on the locked teaser — never on the
// unlocked landing (#13 JS budget).
const StayCodeForm = lazy(() =>
  import("./stay-code-form").then((m) => ({ default: m.StayCodeForm })),
);

export function LazyStayCodeForm({
  slug,
  labels,
}: {
  slug: string;
  labels: StayCodeFormLabels;
}) {
  return (
    <Suspense fallback={null}>
      <StayCodeForm slug={slug} labels={labels} />
    </Suspense>
  );
}
