"use client";

import { Globe, SendHorizonal, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";

import { useHydrated } from "@/lib/use-hydrated";
import type { GalleryItem } from "@/modules/media/schema";
import { HlsVideo } from "@/modules/guest/ui/hls-video";

type Citation =
  | {
      sourceType: "item" | "media";
      sourceId: string;
      title: string;
      href: string;
    }
  | { sourceType: "web"; title: string; url: string };

type ChatMessage = {
  role: "guest" | "assistant";
  text: string;
  citations: Citation[];
  media: GalleryItem[];
  error: boolean;
  mode: string | null;
  needsHost: boolean;
};

type Labels = {
  placeholder: string;
  send: string;
  thinking: string;
  error: string;
  citations: string;
  media: string;
  fromWeb: string;
  webDisclaimer: string;
  askHost: string;
  askHostHint: string;
  comingSoon: string;
};

const emptyAssistant = (): ChatMessage => ({
  role: "assistant",
  text: "",
  citations: [],
  media: [],
  error: false,
  mode: null,
  needsHost: false,
});

// Placeholder until #25 wires it to the host chat with the question
// pre-filled — same pattern as the landing's "Contact host".
function AskHostCta({ labels }: { labels: Labels }) {
  return (
    <div className="flex flex-col gap-1 pl-6">
      <p className="text-muted-foreground text-xs">{labels.askHostHint}</p>
      <button
        type="button"
        disabled
        aria-disabled="true"
        title={labels.comingSoon}
        className="bg-card ring-border text-muted-foreground inline-flex min-h-11 w-fit items-center rounded-full px-4 text-sm font-medium ring-1"
      >
        {labels.askHost} · {labels.comingSoon}
      </button>
    </div>
  );
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function conversationKey(slug: string): string {
  return `ask-conversation:${slug}`;
}

export function AskChat({
  slug,
  sectionId,
  labels,
}: {
  slug: string;
  sectionId?: string;
  labels: Labels;
}) {
  const hydrated = useHydrated();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);

  const updateLast = (update: (message: ChatMessage) => ChatMessage) => {
    setMessages((current) => {
      const next = current.slice();
      const last = next[next.length - 1];
      if (last) next[next.length - 1] = update(last);
      return next;
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = question.trim();
    if (!text || pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setQuestion("");
    setMessages((current) => [
      ...current,
      {
        role: "guest",
        text,
        citations: [],
        media: [],
        error: false,
        mode: null,
        needsHost: false,
      },
      emptyAssistant(),
    ]);

    try {
      const conversationId = sessionStorage.getItem(conversationKey(slug));
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug,
          question: text,
          conversationId: conversationId ?? undefined,
          sectionId,
        }),
      });
      if (!response.ok || !response.body) {
        // The API may carry a localized message (e.g. the 429 rate limit).
        let message = labels.error;
        try {
          const body = (await response.json()) as { message?: string };
          if (body?.message) message = body.message;
        } catch {
          // Keep the generic error.
        }
        updateLast((m) => ({ ...m, text: message, error: true }));
        return;
      }
      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          let event: Record<string, unknown>;
          try {
            event = JSON.parse(line);
          } catch {
            continue;
          }
          if (event.type === "start") {
            sessionStorage.setItem(
              conversationKey(slug),
              String(event.conversationId),
            );
          } else if (event.type === "delta") {
            const delta = String(event.text ?? "");
            updateLast((m) => ({ ...m, text: m.text + delta }));
          } else if (event.type === "reset") {
            // The guide answer is being replaced by a web answer.
            updateLast((m) => ({
              ...m,
              text: "",
              citations: [],
              media: [],
            }));
          } else if (event.type === "final") {
            const final = event;
            updateLast((m) => ({
              ...m,
              text: String(final.answer ?? m.text),
              citations: (final.citations as Citation[]) ?? [],
              media: (final.media as GalleryItem[]) ?? [],
              mode: typeof final.mode === "string" ? final.mode : null,
              needsHost: final.needsHost === true,
            }));
          } else if (event.type === "error") {
            const message = String(event.message ?? labels.error);
            updateLast((m) => ({ ...m, text: message, error: true }));
          }
        }
      }
    } catch {
      updateLast((m) => ({ ...m, text: labels.error, error: true }));
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <div
        aria-live="polite"
        aria-busy={pending}
        className="flex flex-1 flex-col gap-4 pb-4"
      >
        {messages.map((message, index) =>
          message.role === "guest" ? (
            <div key={index} className="flex justify-end">
              <p className="bg-primary text-primary-foreground max-w-[85%] rounded-2xl rounded-br-sm px-4 py-2 text-sm">
                {message.text}
              </p>
            </div>
          ) : (
            <div key={index} className="flex flex-col gap-2">
              {message.mode === "web" ? (
                <div className="flex flex-col gap-1">
                  <span className="bg-card ring-border text-muted-foreground inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-xs ring-1">
                    <Globe className="size-3" aria-hidden />
                    {labels.fromWeb}
                  </span>
                  <p className="text-muted-foreground text-xs">
                    {labels.webDisclaimer}
                  </p>
                </div>
              ) : null}
              <div className="flex items-start gap-2">
                <Sparkles
                  className="text-primary mt-1 size-4 shrink-0"
                  aria-hidden
                />
                <p
                  className={`text-sm whitespace-pre-wrap ${
                    message.error ? "text-destructive" : ""
                  }`}
                >
                  {message.text ||
                    (pending && index === messages.length - 1
                      ? labels.thinking
                      : "")}
                </p>
              </div>
              {message.citations.length > 0 ? (
                <ul
                  aria-label={labels.citations}
                  className="flex flex-wrap gap-2 pl-6"
                >
                  {message.citations.map((citation) =>
                    citation.sourceType === "web" ? (
                      <li key={`web:${citation.url}`}>
                        <a
                          href={citation.url}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="bg-card ring-border hover:bg-accent focus-visible:outline-ring inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium ring-1 focus-visible:outline-2"
                        >
                          {citation.title}
                          <span className="text-muted-foreground font-normal">
                            {hostname(citation.url)}
                          </span>
                        </a>
                      </li>
                    ) : (
                      <li key={`${citation.sourceType}:${citation.sourceId}`}>
                        <Link
                          href={citation.href}
                          className="bg-card ring-border hover:bg-accent focus-visible:outline-ring inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ring-1 focus-visible:outline-2"
                        >
                          {citation.title}
                        </Link>
                      </li>
                    ),
                  )}
                </ul>
              ) : null}
              {message.media.length > 0 ? (
                <ul
                  aria-label={labels.media}
                  className="flex snap-x snap-mandatory gap-3 overflow-x-auto pl-6"
                >
                  {message.media.map((item) => (
                    <li
                      key={item.id}
                      className="w-4/5 shrink-0 snap-start md:w-1/2"
                    >
                      {item.kind === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.src}
                          srcSet={item.srcSet}
                          sizes={item.sizes}
                          alt={item.alt}
                          loading="lazy"
                          decoding="async"
                          className="aspect-video w-full rounded-lg object-cover"
                        />
                      ) : (
                        <HlsVideo
                          src={item.src}
                          poster={item.poster}
                          label={item.alt}
                        />
                      )}
                      {item.caption ? (
                        <p className="text-muted-foreground mt-1 text-xs">
                          {item.caption}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {message.needsHost ? <AskHostCta labels={labels} /> : null}
            </div>
          ),
        )}
      </div>

      <form
        onSubmit={submit}
        className="bg-background/95 border-border sticky bottom-0 -mx-4 flex items-center gap-2 border-t px-4 py-3 backdrop-blur"
      >
        <input
          type="text"
          aria-label={labels.placeholder}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder={labels.placeholder}
          maxLength={500}
          className="bg-card ring-border focus-visible:outline-ring min-h-12 flex-1 rounded-full px-4 text-sm ring-1 focus-visible:outline-2"
        />
        <button
          type="submit"
          disabled={pending || !hydrated}
          aria-label={labels.send}
          className="bg-primary text-primary-foreground ring-border flex min-h-12 min-w-12 items-center justify-center rounded-full ring-1 disabled:opacity-50"
        >
          <SendHorizonal className="size-5" aria-hidden />
        </button>
      </form>
    </div>
  );
}
