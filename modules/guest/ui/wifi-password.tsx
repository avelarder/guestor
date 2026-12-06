"use client";

import { useState } from "react";

type Labels = {
  show: string;
  hide: string;
  copy: string;
  copied: string;
  copyFailed: string;
};

// The only client component on the guest pages: reveals the password and
// copies it, with feedback and a fallback message when the Clipboard API is
// unavailable (non-secure contexts, denied permission).
export function WifiPassword({
  password,
  labels,
}: {
  password: string;
  labels: Labels;
}) {
  const [visible, setVisible] = useState(false);
  const [feedback, setFeedback] = useState<"copied" | "failed" | null>(null);

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(password);
      setFeedback("copied");
    } catch {
      setFeedback("failed");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="bg-muted min-w-32 rounded-lg px-3 py-2 font-mono text-sm break-all">
        {visible ? password : "••••••••"}
      </span>
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="ring-border hover:bg-accent focus-visible:outline-ring min-h-11 rounded-lg px-3 text-sm font-medium ring-1 focus-visible:outline-2"
      >
        {visible ? labels.hide : labels.show}
      </button>
      <button
        type="button"
        onClick={copy}
        className="ring-border hover:bg-accent focus-visible:outline-ring min-h-11 rounded-lg px-3 text-sm font-medium ring-1 focus-visible:outline-2"
      >
        {labels.copy}
      </button>
      <span aria-live="polite" className="text-muted-foreground text-xs">
        {feedback === "copied" ? labels.copied : null}
        {feedback === "failed" ? labels.copyFailed : null}
      </span>
    </div>
  );
}
