import { Video } from "lucide-react";
import { getTranslations } from "next-intl/server";

import {
  createSignedReadUrls,
  getCoverMediaId,
  listSectionMedia,
} from "../repo";

import { SetCoverButton } from "./set-cover-button";

const STATUS_KEYS = {
  uploaded: "statusUploaded",
  processing: "statusProcessing",
  needs_review: "statusNeedsReview",
  published: "statusPublished",
  rejected: "statusRejected",
  failed: "statusFailed",
} as const;

export async function SectionMediaList({
  propertyId,
  sectionId,
}: {
  propertyId: string;
  sectionId: string;
}) {
  const t = await getTranslations("media");
  const [items, coverMediaId] = await Promise.all([
    listSectionMedia(propertyId, sectionId),
    getCoverMediaId(propertyId),
  ]);

  if (items.length === 0) {
    return <p className="text-muted-foreground text-sm">{t("empty")}</p>;
  }

  const imagePaths = items
    .filter((item) => item.kind === "image" && item.storagePath)
    .map((item) => item.storagePath as string);
  const signedUrls = await createSignedReadUrls(imagePaths, 3600);

  return (
    <ul aria-label={t("listLabel")} className="space-y-2">
      {items.map((item) => (
        <li
          key={item.id}
          className="border-border flex items-center gap-3 rounded-lg border p-2"
        >
          {item.kind === "image" ? (
            signedUrls.get(item.storagePath ?? "") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={signedUrls.get(item.storagePath ?? "")}
                alt=""
                className="size-12 rounded object-cover"
              />
            ) : (
              <div className="bg-muted size-12 rounded" />
            )
          ) : (
            <div className="bg-muted flex size-12 items-center justify-center rounded">
              <Video className="size-5" aria-hidden="true" />
            </div>
          )}
          <span className="truncate text-sm">
            {item.kind === "image" ? t("imageBadge") : t("videoBadge")}
          </span>
          <span className="ml-auto flex shrink-0 items-center gap-2">
            {item.id === coverMediaId ? (
              <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-xs font-medium">
                {t("coverBadge")}
              </span>
            ) : item.kind === "image" && item.status === "published" ? (
              <SetCoverButton
                propertyId={propertyId}
                sectionId={sectionId}
                mediaId={item.id}
              />
            ) : null}
            <span className="text-muted-foreground rounded-full border px-2 py-0.5 text-xs">
              {t(STATUS_KEYS[item.status])}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
