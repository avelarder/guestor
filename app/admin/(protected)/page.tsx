import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { ProfileBanner } from "@/modules/admins/ui/profile-banner";

async function AdminContent() {
  await connection();
  const { admin } = await requireAdmin();
  const t = await getTranslations("admin");
  return (
    <>
      {!admin.name && <ProfileBanner />}
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
    </>
  );
}

export default function AdminPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
      <Suspense fallback={null}>
        <AdminContent />
      </Suspense>
    </main>
  );
}
