import { Video } from "lucide-react";
import { getTranslations } from "next-intl/server";

import {
  createSignedReadUrls,
  createSignedVariantUrl,
  listReviewQueue,
} from "../repo";
import { getVariantTransform } from "../variants";

import { ReviewItemForm } from "./review-item-form";

export async function ReviewQueue({ propertyId }: { propertyId: string }) {
  const t = await getTranslations("media");
  const items = await listReviewQueue(propertyId);

  if (items.length === 0) {
    return <p className="text-muted-foreground text-sm">{t("reviewEmpty")}</p>;
  }

  // Preview: the thumb transform, falling back to a plain signed read when
  // transform signing is unavailable (e.g. local dev without imgproxy).
  const previews = new Map<string, string>();
  const fallbackPaths: string[] = [];
  for (const item of items) {
    if (item.kind !== "image" || !item.storagePath) continue;
    const signed = await createSignedVariantUrl(
      item.storagePath,
      getVariantTransform("thumb"),
      3600,
    );
    if (signed) previews.set(item.id, signed);
    else fallbackPaths.push(item.storagePath);
  }
  const fallbackUrls = await createSignedReadUrls(fallbackPaths, 3600);
  for (const item of items) {
    if (previews.has(item.id) || !item.storagePath) continue;
    const fallback = fallbackUrls.get(item.storagePath);
    if (fallback) previews.set(item.id, fallback);
  }

  return (
    <ul aria-label={t("reviewListLabel")} className="space-y-4">
      {items.map((item) => (
        <li
          key={item.id}
          className="border-border space-y-3 rounded-lg border p-3"
        >
          <div className="flex items-start gap-3">
            {item.kind === "image" ? (
              previews.get(item.id) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previews.get(item.id)}
                  alt=""
                  className="size-20 rounded object-cover"
                />
              ) : (
                <div className="bg-muted size-20 rounded" />
              )
            ) : item.muxPlaybackId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`https://image.mux.com/${item.muxPlaybackId}/thumbnail.webp?width=320`}
                alt=""
                className="size-20 rounded object-cover"
              />
            ) : (
              <div className="bg-muted flex size-20 items-center justify-center rounded">
                <Video className="size-6" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm font-medium">
                {item.kind === "image" ? t("imageBadge") : t("videoBadge")} ·{" "}
                {item.sectionName}
              </p>
              {item.aiCaption && (
                <p className="text-muted-foreground text-sm">
                  {item.aiCaption}
                </p>
              )}
              {item.aiTags.length > 0 && (
                <p className="text-muted-foreground text-xs">
                  {t("tagsLabel")}: {item.aiTags.join(", ")}
                </p>
              )}
              {item.aiVisibleItems.length > 0 && (
                <p className="text-muted-foreground text-xs">
                  {t("visibleItemsLabel")}: {item.aiVisibleItems.join(", ")}
                </p>
              )}
            </div>
          </div>
          <ReviewItemForm
            propertyId={propertyId}
            mediaId={item.id}
            initialCaption={item.aiCaption ?? ""}
            initialAlt={(item.aiCaption ?? "").slice(0, 250)}
          />
        </li>
      ))}
    </ul>
  );
}
