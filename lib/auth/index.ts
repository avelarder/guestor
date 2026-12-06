import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import {
  GUEST_SESSION_COOKIE,
  verifyGuestSession,
} from "@/lib/auth/guest-session";
import { createClient } from "@/lib/supabase/server";
import type { AdminProfile } from "@/modules/admins/schema";
import { getGuestSessionContext } from "@/modules/stays/repo";

export {
  GUEST_SESSION_COOKIE,
  signGuestSession,
  verifyGuestSession,
} from "@/lib/auth/guest-session";
export type { GuestSessionPayload } from "@/lib/auth/guest-session";

const STAY_GRACE_PERIOD_MS = 12 * 60 * 60 * 1000;

export type GuestSession = {
  sessionId: string;
  stayId: string;
  propertyId: string;
  expiresAt: string;
  checkOut: string;
};

// Cheap JWT checks live in proxy.ts; this does the DB checks (revocation,
// session and stay status) on every request so admin revoke is immediate.
export const getGuestSession = cache(
  async (slug: string): Promise<GuestSession | null> => {
    const store = await cookies();
    const token = store.get(GUEST_SESSION_COOKIE)?.value;
    if (!token) return null;

    const payload = await verifyGuestSession(token);
    if (!payload || payload.expiresAt <= Date.now()) return null;

    const context = await getGuestSessionContext(payload.sessionId);
    if (!context) return null;

    const { session, stay, property } = context;
    if (property.id !== payload.propertyId || property.slug !== slug) {
      return null;
    }
    if (session.stayId !== payload.stayId) return null;
    if (session.revokedAt || session.deletedAt) return null;
    if (new Date(session.expiresAt).getTime() <= Date.now()) return null;
    if (stay.status !== "active" || stay.deletedAt) return null;
    if (
      new Date(stay.checkOut).getTime() + STAY_GRACE_PERIOD_MS <=
      Date.now()
    ) {
      return null;
    }

    return {
      sessionId: session.id,
      stayId: session.stayId,
      propertyId: session.propertyId,
      expiresAt: session.expiresAt,
      checkOut: stay.checkOut,
    };
  },
);

export const requireGuestSession = cache(
  async (slug: string): Promise<GuestSession> => {
    const session = await getGuestSession(slug);
    if (!session) redirect(`/${slug}`);
    return session;
  },
);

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
