import { getTranslations } from "next-intl/server";

export async function QrKitLinks({ propertyId }: { propertyId: string }) {
  const t = await getTranslations("qrKit");
  return (
    <section className="border-border mt-6 rounded-lg border p-4">
      <h2 className="text-base font-semibold">{t("title")}</h2>
      <p className="text-muted-foreground mt-1 text-sm">{t("description")}</p>
      <div className="mt-3 flex items-center gap-4">
        <a
          href={`/admin/properties/${propertyId}/qr-kit?format=a4`}
          download
          className="focus-visible:ring-ring inline-flex min-h-11 items-center rounded-sm text-sm font-medium underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
        >
          {t("downloadA4")}
        </a>
        <a
          href={`/admin/properties/${propertyId}/qr-kit?format=a6`}
          download
          className="focus-visible:ring-ring inline-flex min-h-11 items-center rounded-sm text-sm font-medium underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
        >
          {t("downloadA6")}
        </a>
      </div>
    </section>
  );
}
