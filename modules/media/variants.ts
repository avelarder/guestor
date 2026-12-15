// On-the-fly Supabase image transform presets (no stored variant files).
// Supabase serves WebP automatically to clients that accept it.
export const MEDIA_VARIANTS = {
  thumb: { width: 320, height: 320, resize: "cover", quality: 75 },
  medium: { width: 960, resize: "contain", quality: 75 },
  large: { width: 1920, resize: "contain", quality: 75 },
} as const;

export type MediaVariant = keyof typeof MEDIA_VARIANTS;

export type MediaVariantTransform = {
  width: number;
  height?: number;
  resize: "cover" | "contain";
  quality: number;
};

export function getVariantTransform(
  variant: MediaVariant,
): MediaVariantTransform {
  return MEDIA_VARIANTS[variant];
}
