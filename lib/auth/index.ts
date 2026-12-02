import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { createClient } from "@/lib/supabase/server";
import type { AdminProfile } from "@/modules/admins/schema";

export type GuestSessionPayload = {
  stayId: string;
  propertyId: string;
  expiresAt: number;
};

export async function signGuestSession(
  _payload: GuestSessionPayload,
): Promise<string> {
  throw new Error("Not implemented");
}

export async function verifyGuestSession(
  _token: string,
): Promise<GuestSessionPayload> {
  throw new Error("Not implemented");
}

export function safeNext(value: string | null | undefined): string {
  if (
    value &&
    !value.includes("\\") &&
    (value === "/admin" ||
      value.startsWith("/admin/") ||
      value.startsWith("/admin?") ||
      value.startsWith("/admin#"))
  ) {
    return value;
  }
  return "/admin";
}

export const requireAdmin = cache(
  async (): Promise<{
    userId: string;
    admin: AdminProfile;
  }> => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      redirect("/admin/sign-in");
    }

    const { data: admin } = await supabase
      .from("admins")
      .select("id, name, phone, deleted_at")
      .eq("id", user.id)
      .maybeSingle();
    if (!admin || admin.deleted_at) {
      redirect("/admin/auth/sign-out?error=account_disabled");
    }

    return {
      userId: user.id,
      admin: { id: admin.id, name: admin.name, phone: admin.phone },
    };
  },
);
