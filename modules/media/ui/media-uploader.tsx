"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { useHydrated } from "@/lib/use-hydrated";

import {
  createImageUpload,
  createVideoUpload,
  finalizeImageUpload,
  finalizeVideoUpload,
} from "../actions";
import {
  ACCEPTED_MIME_TYPES,
  isImageMimeType,
  isVideoMimeType,
  MAX_FILES_PER_BATCH,
  validateFile,
} from "../schema";

type FileState = "queued" | "uploading" | "processing" | "done" | "error";

type QueueItem = {
  id: string;
  file: File;
  state: FileState;
  progress: number;
  errorKey?: string;
};

const ACCEPT = ACCEPTED_MIME_TYPES.join(",");

let nextId = 0;

export function MediaUploader({
  propertyId,
  sectionId,
  videoEnabled,
}: {
  propertyId: string;
  sectionId: string;
  videoEnabled: boolean;
}) {
  const t = useTranslations("media");
  const router = useRouter();
  const hydrated = useHydrated();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<QueueItem[]>([]);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const queueRef = useRef(false);

  const patch = (id: string, update: Partial<QueueItem>) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...update } : item)),
    );
  };

  const uploadImage = async (item: QueueItem): Promise<boolean> => {
    const created = await createImageUpload({
      propertyId,
      sectionId,
      fileName: item.file.name,
      mimeType: item.file.type,
      size: item.file.size,
    });
    if (created.status !== "success" || !created.path || !created.token) {
      patch(item.id, {
        state: "error",
        errorKey: created.formError ?? "errorUploadFailed",
      });
      return false;
    }
    const supabase = createClient();
    const { error } = await supabase.storage
      .from("media")
      .uploadToSignedUrl(created.path, created.token, item.file, {
        contentType: item.file.type,
      });
    if (error) {
      patch(item.id, { state: "error", errorKey: "errorUploadFailed" });
      return false;
    }
    patch(item.id, { state: "processing", progress: 100 });
    const finalized = await finalizeImageUpload({
      propertyId,
      sectionId,
      uploadId: created.uploadId,
    });
    if (finalized.status !== "success") {
      patch(item.id, {
        state: "error",
        errorKey: finalized.formError ?? "errorUploadFailed",
      });
      return false;
    }
    patch(item.id, { state: "done" });
    return true;
  };

  const uploadVideo = async (item: QueueItem): Promise<boolean> => {
    const created = await createVideoUpload({
      propertyId,
      sectionId,
      fileName: item.file.name,
      mimeType: item.file.type,
      size: item.file.size,
    });
    if (created.status !== "success" || !created.url) {
      patch(item.id, {
        state: "error",
        errorKey: created.formError ?? "errorUploadFailed",
      });
      return false;
    }
    const { createUpload } = await import("@mux/upchunk");
    const upload = createUpload({
      endpoint: created.url,
      file: item.file,
      method: "PUT",
    });
    upload.on("progress", (event) => {
      patch(item.id, { progress: Math.round(event.detail) });
    });
    const ok = await new Promise<boolean>((resolve) => {
      upload.on("success", () => resolve(true));
      upload.on("error", () => resolve(false));
    });
    if (!ok) {
      patch(item.id, { state: "error", errorKey: "errorUploadFailed" });
      return false;
    }
    patch(item.id, { state: "processing", progress: 100 });
    const finalized = await finalizeVideoUpload({
      propertyId,
      sectionId,
      uploadId: created.uploadId,
    });
    if (finalized.status !== "success") {
      patch(item.id, {
        state: "error",
        errorKey: finalized.formError ?? "errorUploadFailed",
      });
      return false;
    }
    patch(item.id, { state: "done" });
    return true;
  };

  const enqueue = (files: File[]) => {
    if (files.length === 0) return;
    setBatchError(null);
    if (files.length > MAX_FILES_PER_BATCH) {
      setBatchError("errorBatch");
      return;
    }
    const queued: QueueItem[] = files.map((file) => {
      let errorKey: string | undefined;
      if (isVideoMimeType(file.type) && !videoEnabled) {
        errorKey = "errorVideoUnavailable";
      } else {
        errorKey = validateFile(file) ?? undefined;
      }
      return {
        id: `f${nextId++}`,
        file,
        state: errorKey ? "error" : "queued",
        progress: 0,
        errorKey,
      };
    });
    setItems((current) => [...current, ...queued]);
    void processQueue(queued);
  };

  const processQueue = async (queued: QueueItem[]) => {
    if (queueRef.current) return;
    queueRef.current = true;
    setBusy(true);
    let anyDone = false;
    try {
      for (const item of queued) {
        if (item.state === "error") continue;
        patch(item.id, { state: "uploading", progress: 0 });
        try {
          const done = isImageMimeType(item.file.type)
            ? await uploadImage(item)
            : await uploadVideo(item);
          anyDone = anyDone || done;
        } catch {
          patch(item.id, { state: "error", errorKey: "errorUploadFailed" });
        }
      }
    } finally {
      queueRef.current = false;
      setBusy(false);
      if (anyDone) router.refresh();
    }
  };

  const describe = (item: QueueItem): string => {
    switch (item.state) {
      case "queued":
        return t("stateQueued");
      case "uploading":
        return t("stateUploading", { percent: item.progress });
      case "processing":
        return t("stateProcessing");
      case "done":
        return t("stateDone");
      case "error":
        return t(item.errorKey ?? "errorUploadFailed", {
          name: item.file.name,
        });
    }
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          if (!hydrated || busy) return;
          enqueue(Array.from(event.dataTransfer.files));
        }}
        className={`flex min-h-32 flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
          dragOver ? "border-primary bg-muted" : "border-border bg-background"
        }`}
      >
        <p className="text-sm">{t("dropzone")}</p>
        <p className="text-muted-foreground text-xs">{t("or")}</p>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={!hydrated || busy}
          onClick={() => inputRef.current?.click()}
        >
          {t("chooseFiles")}
        </Button>
        <p className="text-muted-foreground text-xs">{t("hint")}</p>
      </div>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT}
        aria-label={t("chooseFilesLabel")}
        className="hidden"
        disabled={!hydrated}
        onChange={(event) => {
          enqueue(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      {batchError && (
        <p role="alert" className="text-destructive text-sm">
          {t(batchError)}
        </p>
      )}
      {items.length > 0 && (
        <ul aria-live="polite" className="space-y-1 text-sm">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-2"
            >
              <span className="truncate">{item.file.name}</span>
              <span
                className={
                  item.state === "error"
                    ? "text-destructive shrink-0"
                    : "text-muted-foreground shrink-0"
                }
              >
                {describe(item)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
