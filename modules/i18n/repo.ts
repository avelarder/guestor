import "server-only";

import { createServiceRoleClient } from "@/lib/supabase/service-role";

import { localeSchema, type Locale } from "./schema";

export async function getDefaultLocaleBySlug(
  slug: string,
): Promise<Locale | null> {
  try {
    const { data, error } = await createServiceRoleClient()
      .from("properties")
      .select("default_locale")
      .eq("slug", slug)
      .maybeSingle();
    if (error || !data) return null;
    const parsed = localeSchema.safeParse(data.default_locale);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
