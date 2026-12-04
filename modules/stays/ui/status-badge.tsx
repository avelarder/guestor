import { getTranslations } from "next-intl/server";

import type { StayStatus } from "../schema";

export async function StatusBadge({ status }: { status: StayStatus }) {
  const t = await getTranslations("stays");
  return (
    <span className="bg-accent text-muted-foreground rounded-full px-2 py-0.5 text-xs">
      {t(`status.${status}`)}
    </span>
  );
}
