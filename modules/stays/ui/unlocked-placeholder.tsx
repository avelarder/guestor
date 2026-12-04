import { getTranslations } from "next-intl/server";

// Minimal unlocked view; #13 replaces this with the section grid.
export async function UnlockedPlaceholder({ name }: { name: string }) {
  const t = await getTranslations("guestTeaser");
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-center text-2xl font-semibold">{name}</h1>
      <p className="text-muted-foreground text-sm">{t("unlocked")}</p>
    </main>
  );
}
