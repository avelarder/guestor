"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { applyKnowledgeTemplate, type ApplyTemplateState } from "../actions";
import { TEMPLATE_PACKS, type TemplatePackId } from "../types";

const initialState: ApplyTemplateState = { status: "idle" };

export function TemplatePicker({ propertyId }: { propertyId: string }) {
  const t = useTranslations("knowledge");
  const tPacks = useTranslations("knowledgeTemplates.packs");
  const [state, setState] = useState(initialState);
  const [pending, startTransition] = useTransition();

  const submit = (pack: TemplatePackId) => {
    if (pending) return;
    const formData = new FormData();
    formData.set("property_id", propertyId);
    formData.set("template", pack);
    startTransition(async () => {
      const next = await applyKnowledgeTemplate(state, formData);
      setState(next);
      if (next.status === "success") {
        window.location.reload();
      }
    });
  };

  return (
    <div className="mt-6 space-y-3">
      <p className="text-sm font-medium">{t("templateTitle")}</p>
      {state.formError && (
        <p role="alert" className="text-destructive text-sm">
          {t(state.formError)}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        {TEMPLATE_PACKS.map((pack) => (
          <button
            key={pack}
            type="button"
            disabled={pending}
            onClick={() => submit(pack)}
            className="border-border min-h-11 rounded-lg border px-3 text-sm font-medium"
          >
            {tPacks(pack)}
          </button>
        ))}
      </div>
    </div>
  );
}
