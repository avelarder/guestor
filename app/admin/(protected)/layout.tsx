import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";

import { requireAdmin } from "@/lib/auth";
import { AdminHeader } from "@/modules/admins/ui/admin-header";

async function ProtectedShell({ children }: { children: ReactNode }) {
  await connection();
  await requireAdmin();
  return (
    <>
      <AdminHeader />
      {children}
    </>
  );
}

export const instant = false;

export default function ProtectedLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <ProtectedShell>{children}</ProtectedShell>
    </Suspense>
  );
}
