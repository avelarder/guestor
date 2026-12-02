import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { ProfileBanner } from "@/modules/admins/ui/profile-banner";
import { listOwnProperties } from "@/modules/properties/repo";
import { PropertyList } from "@/modules/properties/ui/property-list";

async function AdminContent() {
  await connection();
  const { admin } = await requireAdmin();
  const properties = await listOwnProperties();
  const t = await getTranslations("properties");
  return (
    <>
      {!admin.name && <ProfileBanner />}
      <h1 className="mt-6 text-2xl font-semibold">{t("title")}</h1>
      <PropertyList properties={properties} />
    </>
  );
}

export default function AdminPage() {
  return (
    <main className="flex min-h-screen flex-col items-center p-6">
      <Suspense fallback={null}>
        <AdminContent />
      </Suspense>
    </main>
  );
}
