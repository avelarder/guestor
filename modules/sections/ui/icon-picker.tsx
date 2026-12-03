"use client";

import { useTranslations } from "next-intl";
import { createElement, useState } from "react";

import {
  DEFAULT_ICON,
  SECTION_ICONS,
  SECTION_ICON_KEYS,
  resolveSectionIcon,
  type SectionIconKey,
} from "../icons";
import type { SectionKind } from "../schema";

export function IconPicker({
  kind,
  defaultValue,
}: {
  kind: SectionKind;
  defaultValue?: SectionIconKey | null;
}) {
  const t = useTranslations("sections");
  const [selected, setSelected] = useState<SectionIconKey | "">(
    defaultValue ?? "",
  );

  const defaultIcon = resolveSectionIcon(null, kind);

  return (
    <div>
      <input type="hidden" name="icon" value={selected} />
      <div
        role="radiogroup"
        aria-label={t("iconLabel")}
        className="grid grid-cols-4 gap-2"
      >
        <button
          type="button"
          role="radio"
          aria-checked={selected === ""}
          onClick={() => setSelected("")}
          className={`border-border focus-visible:border-ring focus-visible:ring-ring/50 flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg border p-2 text-xs outline-none focus-visible:ring-3 ${
            selected === "" ? "border-primary bg-accent" : ""
          }`}
        >
          {createElement(defaultIcon, {
            className: "size-5",
            "aria-hidden": true,
          })}
          <span>{t("iconDefault")}</span>
        </button>
        {SECTION_ICON_KEYS.map((key) => {
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={selected === key}
              onClick={() => setSelected(key)}
              className={`border-border focus-visible:border-ring focus-visible:ring-ring/50 flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg border p-2 text-xs outline-none focus-visible:ring-3 ${
                selected === key ? "border-primary bg-accent" : ""
              }`}
            >
              {createElement(SECTION_ICONS[key], {
                className: "size-5",
                "aria-hidden": true,
              })}
              <span>{t(`icons.${key}`)}</span>
            </button>
          );
        })}
      </div>
      {selected === "" && (
        <p className="text-muted-foreground mt-2 text-sm">
          {t("iconDefaultHint", { icon: t(`icons.${DEFAULT_ICON[kind]}`) })}
        </p>
      )}
    </div>
  );
}
