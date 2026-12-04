"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useTransition, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";

import {
  createSection,
  updateSection,
  type SectionFormState,
} from "../actions";
import type { Section, SectionKind } from "../schema";
import { IconPicker } from "./icon-picker";

const initialState: SectionFormState = { status: "idle" };

const inputClass =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 min-h-11 w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-3";

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}

export function SectionForm({
  propertyId,
  section,
  initialKind,
}: {
  propertyId: string;
  section?: Section;
  initialKind?: SectionKind;
}) {
  const t = useTranslations("sections");
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState(initialState);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [kind, setKind] = useState<SectionKind>(
    section?.kind ?? initialKind ?? "inside",
  );

  const isEdit = section !== undefined;
  const errors = state.fieldErrors ?? {};

  const submit = () => {
    const form = formRef.current;
    if (!form || pending) return;
    const formData = new FormData(form);
    startTransition(async () => {
      const next = await (isEdit
        ? updateSection(state, formData)
        : createSection(state, formData));
      setState(next);
      if (next.redirectTo) {
        // Prefetched client-cache entries for the target page are not
        // invalidated by push/refresh in Next 16, so navigate hard.
        window.location.assign(next.redirectTo);
      }
    });
  };

  return (
    <form
      ref={formRef}
      className="mt-6 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <input type="hidden" name="property_id" value={propertyId} />
      {isEdit && <input type="hidden" name="section_id" value={section.id} />}
      {state.formError && (
        <p role="alert" className="text-destructive text-sm">
          {t(state.formError)}
        </p>
      )}
      {state.status === "success" && (
        <p role="status" className="text-sm text-green-700 dark:text-green-400">
          {t("saved")}
        </p>
      )}

      <Field
        id="name"
        label={t("nameLabel")}
        error={errors.name?.[0] && t(errors.name[0])}
      >
        <input
          id="name"
          name="name"
          type="text"
          required
          maxLength={60}
          defaultValue={section?.name ?? ""}
          className={inputClass}
          aria-invalid={errors.name?.[0] ? true : undefined}
          aria-describedby={errors.name?.[0] ? "name-error" : undefined}
        />
      </Field>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("kindLabel")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["inside", "outside"] as const).map((value) => (
            <label
              key={value}
              className={`border-border has-checked:border-primary has-checked:bg-accent flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm ${
                errors.kind?.[0] ? "border-destructive" : ""
              }`}
            >
              <input
                type="radio"
                name="kind"
                value={value}
                checked={kind === value}
                onChange={() => setKind(value)}
                className="size-4"
              />
              {t(`kind.${value}`)}
            </label>
          ))}
        </div>
        {errors.kind?.[0] && (
          <p className="text-destructive text-sm">{t(errors.kind[0])}</p>
        )}
      </fieldset>

      <div className="space-y-2">
        <span className="block text-sm font-medium">{t("iconLabel")}</span>
        <IconPicker kind={kind} defaultValue={section?.icon ?? null} />
        {errors.icon?.[0] && (
          <p className="text-destructive text-sm">{t(errors.icon[0])}</p>
        )}
      </div>

      <Button
        type="submit"
        className="min-h-11 w-full text-base"
        disabled={pending || !hydrated}
        onClick={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {isEdit ? t("save") : t("create")}
      </Button>
    </form>
  );
}
