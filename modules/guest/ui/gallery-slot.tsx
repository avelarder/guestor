import { getTranslations } from "next-intl/server";

import type { GalleryItem } from "@/modules/media/schema";

import { HlsVideo } from "./hls-video";

export async function GallerySlot({ items }: { items: GalleryItem[] }) {
  const t = await getTranslations("guestLanding");
  if (items.length === 0) return null;

  return (
    <section aria-label={t("galleryLabel")} className="mb-6">
      <ul className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 md:grid md:snap-none md:grid-cols-2 md:overflow-visible md:pb-0">
        {items.map((item, index) => (
          <li
            key={item.id}
            className="w-4/5 shrink-0 snap-start md:w-auto md:shrink"
          >
            <figure className="space-y-1">
              {item.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.src}
                  srcSet={item.srcSet}
                  sizes={item.sizes}
                  width={item.width ?? undefined}
                  height={item.height ?? undefined}
                  alt={item.alt}
                  loading={index === 0 ? "eager" : "lazy"}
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
              {item.caption && (
                <figcaption className="text-muted-foreground text-sm">
                  {item.caption}
                </figcaption>
              )}
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}
