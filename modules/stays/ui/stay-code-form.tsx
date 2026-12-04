"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";

const CODE_PATTERN = /^\d{6}$/;

type ErrorState =
  | { kind: "format" }
  | { kind: "invalid" }
  | { kind: "locked"; minutes: number }
  | { kind: "generic" };

export function StayCodeForm({ slug }: { slug: string }) {
  const t = useTranslations("guestTeaser");
  const router = useRouter();
  const errorId = useId();
  const [code, setCode] = useState("");
  const [error, setError] = useState<ErrorState | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const hydrated = useHydrated();

  function errorMessage(state: ErrorState): string {
    switch (state.kind) {
      case "format":
        return t("errorInvalidFormat");
      case "invalid":
        return t("errorInvalidCode");
      case "locked":
        return t("errorLocked", { minutes: state.minutes });
      case "generic":
        return t("errorGeneric");
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem(
      "code",
    ) as HTMLInputElement | null;
    const normalized = (input?.value ?? code).replace(/\s/g, "");
    if (!CODE_PATTERN.test(normalized)) {
      setError({ kind: "format" });
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/stay/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, code: normalized }),
      });
      if (response.ok) {
        router.refresh();
        return;
      }
      const data = (await response.json().catch(() => null)) as {
        error?: string;
        retryAfter?: number;
      } | null;
      if (response.status === 401 && data?.error === "invalid_code") {
        setError({ kind: "invalid" });
      } else if (response.status === 429 && data?.error === "locked") {
        setError({
          kind: "locked",
          minutes: Math.max(1, Math.ceil((data.retryAfter ?? 60) / 60)),
        });
      } else {
        setError({ kind: "generic" });
      }
    } catch {
      setError({ kind: "generic" });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex w-full max-w-sm flex-col gap-3"
      noValidate
    >
      <label htmlFor="stay-code" className="text-sm font-medium">
        {t("codeLabel")}
      </label>
      <input
        id="stay-code"
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(event) => setCode(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="border-input bg-background text-foreground focus-visible:ring-ring min-h-11 rounded-md border px-3 text-center text-lg tracking-[0.5em] shadow-xs focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none dark:focus-visible:ring-offset-gray-950"
      />
      {error && (
        <p id={errorId} role="alert" className="text-destructive text-sm">
          {errorMessage(error)}
        </p>
      )}
      <Button
        type="submit"
        disabled={isSubmitting || !hydrated}
        className="min-h-11 w-full text-base"
      >
        {isSubmitting ? t("submitting") : t("submit")}
      </Button>
    </form>
  );
}
