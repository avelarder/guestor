import { createClient } from "@/lib/supabase/server";

import type { AdminProfile, ProfileInput } from "./schema";

export async function getOwnProfile(
  userId: string,
): Promise<AdminProfile | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("admins")
    .select("id, name, phone")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateOwnProfile(
  userId: string,
  { name, phone }: ProfileInput,
): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("admins")
    .update({ name, phone })
    .eq("id", userId);
  if (error) throw error;
}
