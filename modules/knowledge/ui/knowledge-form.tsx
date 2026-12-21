"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useTransition, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import type { Section } from "@/modules/sections/schema";

import {
  createKnowledgeItem,
  updateKnowledgeItem,
  type KnowledgeFormState,
} from "../actions";
import type { KnowledgeItem, KnowledgeType } from "../types";
import { ScheduleEditor } from "./schedule-editor";
import { typeLabelKey } from "./type-labels";

const initialState: KnowledgeFormState = { status: "idle" };

const inputClass =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 min-h-11 w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-3";

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-destructive text-sm">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function dataValue(item: KnowledgeItem | undefined, key: string): string {
  const value = item?.data[key];
  return typeof value === "string" ? value : "";
}

function stepsValue(item: KnowledgeItem | undefined): string {
  const steps = item?.data.steps;
  return Array.isArray(steps) ? steps.join("\n") : "";
}

function TypeFields({
  type,
  item,
  t,
  errors,
  inputClass,
  fieldProps,
}: {
  type: KnowledgeType;
  item?: KnowledgeItem;
  t: (key: string) => string;
  errors: Record<string, string[] | undefined>;
  inputClass: string;
  fieldProps: (id: string) => Record<string, unknown>;
}) {
  const e = (key: string) => errors[`data.${key}`]?.[0];
  const et = (key: string) => (e(key) ? t(e(key)!) : undefined);
  if (type === "instruction") {
    return (
      <Field
        id="data.steps"
        label={t("stepsLabel")}
        error={et("steps")}
        hint={t("stepsHint")}
      >
        <textarea
          id="data.steps"
          name="data.steps"
          rows={4}
          defaultValue={stepsValue(item)}
          className={inputClass}
          aria-invalid={e("steps") ? true : undefined}
          aria-describedby={e("steps") ? "data.steps-error" : "data.steps-hint"}
        />
      </Field>
    );
  }
  if (type === "item_location") {
    return (
      <>
        <Field id="data.item" label={t("itemLabel")} error={et("item")}>
          <input
            id="data.item"
            name="data.item"
            type="text"
            maxLength={80}
            defaultValue={dataValue(item, "item")}
            className={inputClass}
            {...fieldProps("data.item")}
          />
        </Field>
        <Field
          id="data.location"
          label={t("locationLabel")}
          error={et("location")}
        >
          <input
            id="data.location"
            name="data.location"
            type="text"
            maxLength={200}
            defaultValue={dataValue(item, "location")}
            className={inputClass}
            {...fieldProps("data.location")}
          />
        </Field>
      </>
    );
  }
  if (type === "appliance") {
    return (
      <>
        <Field id="data.name" label={t("nameLabel")} error={et("name")}>
          <input
            id="data.name"
            name="data.name"
            type="text"
            maxLength={80}
            defaultValue={dataValue(item, "name")}
            className={inputClass}
            {...fieldProps("data.name")}
          />
        </Field>
        <Field id="data.brand" label={t("brandLabel")} error={et("brand")}>
          <input
            id="data.brand"
            name="data.brand"
            type="text"
            maxLength={80}
            defaultValue={dataValue(item, "brand")}
            className={inputClass}
            {...fieldProps("data.brand")}
          />
        </Field>
        <Field id="data.model" label={t("modelLabel")} error={et("model")}>
          <input
            id="data.model"
            name="data.model"
            type="text"
            maxLength={80}
            defaultValue={dataValue(item, "model")}
            className={inputClass}
            {...fieldProps("data.model")}
          />
        </Field>
        <Field
          id="data.manual_url"
          label={t("manualUrlLabel")}
          error={et("manual_url")}
        >
          <input
            id="data.manual_url"
            name="data.manual_url"
            type="url"
            inputMode="url"
            maxLength={500}
            defaultValue={dataValue(item, "manual_url")}
            className={inputClass}
            {...fieldProps("data.manual_url")}
          />
        </Field>
      </>
    );
  }
  if (type === "contact") {
    return (
      <>
        <Field id="data.name" label={t("nameLabel")} error={et("name")}>
          <input
            id="data.name"
            name="data.name"
            type="text"
            maxLength={80}
            defaultValue={dataValue(item, "name")}
            className={inputClass}
            {...fieldProps("data.name")}
          />
        </Field>
        <Field id="data.role" label={t("roleLabel")} error={et("role")}>
          <input
            id="data.role"
            name="data.role"
            type="text"
            maxLength={80}
            defaultValue={dataValue(item, "role")}
            className={inputClass}
            {...fieldProps("data.role")}
          />
        </Field>
        {errors["data.contact_methods"]?.[0] && (
          <p role="alert" className="text-destructive text-sm">
            {t(errors["data.contact_methods"][0])}
          </p>
        )}
        <Field id="data.phone" label={t("phoneLabel")} error={et("phone")}>
          <input
            id="data.phone"
            name="data.phone"
            type="tel"
            maxLength={20}
            defaultValue={dataValue(item, "phone")}
            className={inputClass}
            {...fieldProps("data.phone")}
          />
        </Field>
        <Field id="data.email" label={t("emailLabel")} error={et("email")}>
          <input
            id="data.email"
            name="data.email"
            type="email"
            defaultValue={dataValue(item, "email")}
            className={inputClass}
            {...fieldProps("data.email")}
          />
        </Field>
        <Field id="data.url" label={t("urlLabel")} error={et("url")}>
          <input
            id="data.url"
            name="data.url"
            type="url"
            inputMode="url"
            maxLength={500}
            defaultValue={dataValue(item, "url")}
            className={inputClass}
            {...fieldProps("data.url")}
          />
        </Field>
      </>
    );
  }
  if (type === "emergency") {
    return (
      <>
        {errors["data.emergency_info"]?.[0] && (
          <p role="alert" className="text-destructive text-sm">
            {t(errors["data.emergency_info"][0])}
          </p>
        )}
        <Field id="data.phone" label={t("phoneLabel")} error={et("phone")}>
          <input
            id="data.phone"
            name="data.phone"
            type="tel"
            maxLength={20}
            defaultValue={dataValue(item, "phone")}
            className={inputClass}
            {...fieldProps("data.phone")}
          />
        </Field>
        <Field
          id="data.address"
          label={t("addressLabel")}
          error={et("address")}
        >
          <input
            id="data.address"
            name="data.address"
            type="text"
            maxLength={200}
            defaultValue={dataValue(item, "address")}
            className={inputClass}
            {...fieldProps("data.address")}
          />
        </Field>
      </>
    );
  }
  return null;
}

export function KnowledgeForm({
  propertyId,
  sections,
  type,
  item,
}: {
  propertyId: string;
  sections: Section[];
  type: KnowledgeType;
  item?: KnowledgeItem;
}) {
  const t = useTranslations("knowledge");
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState(initialState);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();

  const isEdit = item !== undefined;
  const errors = state.fieldErrors ?? {};

  const fieldProps = (id: string) => ({
    "aria-invalid": errors[id]?.[0] ? true : undefined,
    "aria-describedby": errors[id]?.[0] ? `${id}-error` : undefined,
  });

  const submit = () => {
    const form = formRef.current;
    if (!form || pending) return;
    const formData = new FormData(form);
    startTransition(async () => {
      const next = await (isEdit
        ? updateKnowledgeItem(state, formData)
        : createKnowledgeItem(state, formData));
      setState(next);
      if (next.redirectTo) {
        // Prefetched client-cache entries are not invalidated by push in
        // Next 16, so navigate hard.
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
      <input type="hidden" name="type" value={type} />
      {isEdit && <input type="hidden" name="item_id" value={item.id} />}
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

      {isEdit && (
        <div className="space-y-2">
          <span className="block text-sm font-medium">{t("typeLabel")}</span>
          <p className="border-border bg-muted text-muted-foreground flex min-h-11 items-center rounded-lg border px-3 text-sm">
            {t(typeLabelKey(item.type))}
          </p>
        </div>
      )}

      <Field
        id="title"
        label={t("titleLabel")}
        error={errors.title?.[0] && t(errors.title[0])}
      >
        <input
          id="title"
          name="title"
          type="text"
          required
          maxLength={120}
          defaultValue={item?.title ?? ""}
          className={inputClass}
          {...fieldProps("title")}
        />
      </Field>

      <Field
        id="section_id"
        label={t("sectionLabel")}
        error={errors.section_id?.[0] && t(errors.section_id[0])}
      >
        <select
          id="section_id"
          name="section_id"
          defaultValue={item?.sectionId ?? ""}
          className={inputClass}
          {...fieldProps("section_id")}
        >
          <option value="">{t("sectionNone")}</option>
          {sections.map((section) => (
            <option key={section.id} value={section.id}>
              {section.name}
            </option>
          ))}
        </select>
      </Field>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("visibilityLabel")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["public", "stay_only"] as const).map((value) => (
            <label
              key={value}
              className="border-border has-checked:border-primary has-checked:bg-accent flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm"
            >
              <input
                type="radio"
                name="visibility"
                value={value}
                defaultChecked={(item?.visibility ?? "public") === value}
                className="size-4"
              />
              {t(`visibility.${value}`)}
            </label>
          ))}
        </div>
        {errors.visibility?.[0] && (
          <p className="text-destructive text-sm">{t(errors.visibility[0])}</p>
        )}
      </fieldset>

      <label
        htmlFor="checkin_essential"
        className="border-border has-checked:border-primary has-checked:bg-accent flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm"
      >
        <input
          id="checkin_essential"
          name="checkin_essential"
          type="checkbox"
          defaultChecked={item?.checkinEssential ?? false}
          className="size-4"
        />
        {t("checkinEssential")}
      </label>

      <TypeFields
        type={item?.type ?? type}
        item={item}
        t={t}
        errors={errors}
        inputClass={inputClass}
        fieldProps={fieldProps}
      />

      {type === "schedule" && (
        <ScheduleEditor schedule={item?.schedule} errors={errors} />
      )}

      <Field
        id="body_md"
        label={t("bodyLabel")}
        error={errors.body_md?.[0] && t(errors.body_md[0])}
        hint={t("secretsHint")}
      >
        <textarea
          id="body_md"
          name="body_md"
          rows={6}
          maxLength={5000}
          defaultValue={item?.bodyMd ?? ""}
          className={inputClass}
          aria-invalid={errors.body_md?.[0] ? true : undefined}
          aria-describedby={
            errors.body_md?.[0] ? "body_md-error" : "body_md-hint"
          }
        />
      </Field>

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
