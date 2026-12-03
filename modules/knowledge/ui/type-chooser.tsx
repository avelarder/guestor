import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { KNOWLEDGE_TYPES } from "../types";
import { typeLabelKey } from "./type-labels";

export async function TypeChooser({ propertyId }: { propertyId: string }) {
  const t = await getTranslations("knowledge");
  return (
    <div className="mt-6">
      <p className="text-sm font-medium">{t("chooseType")}</p>
      <ul className="mt-3 grid grid-cols-1 gap-2">
        {KNOWLEDGE_TYPES.map((type) => (
          <li key={type}>
            <Link
              href={`/admin/properties/${propertyId}/knowledge/new?type=${type}`}
              className="border-border flex min-h-11 items-center rounded-lg border px-3 text-sm font-medium"
            >
              {t(typeLabelKey(type))}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
