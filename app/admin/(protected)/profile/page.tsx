import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { ProfileForm } from "@/modules/admins/ui/profile-form";

async function ProfileContent() {
  await connection();
  const { admin } = await requireAdmin();
  const t = await getTranslations("adminProfile");
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">{t("description")}</p>
      <ProfileForm
        defaultName={admin.name ?? ""}
        defaultPhone={admin.phone ?? ""}
      />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-6">
      <Suspense fallback={null}>
        <ProfileContent />
      </Suspense>
    </main>
  );
}
