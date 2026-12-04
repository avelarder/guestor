// Reserved slot for the section media gallery. #16 fills it with content;
// until then it renders nothing when there is no media.
export function GallerySlot({ media }: { media: [] }) {
  if (media.length === 0) return null;
  return null;
}
