"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import { localeNames, locales, type Locale } from "@/modules/i18n/schema";

import {
  createProperty,
  updateProperty,
  type PropertyFormState,
} from "../actions";
import { generateSlug, type Property } from "../schema";

const initialState: PropertyFormState = { status: "idle" };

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

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function PropertyForm({
  property,
  timeZones,
}: {
  property?: Property;
  timeZones: string[];
}) {
  const t = useTranslations("properties");
  const tPacks = useTranslations("knowledgeTemplates.packs");
  const uiLocale = useLocale() as Locale;
  const formRef = useRef<HTMLFormElement>(null);
  const slugEditedRef = useRef(false);
  const timezoneRef = useRef<HTMLSelectElement>(null);
  const [state, setState] = useState(initialState);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [slug, setSlug] = useState(property?.slug ?? "");
  const [slugWarning, setSlugWarning] = useState(false);

  const isEdit = property !== undefined;

  // The server cannot know the browser time zone, and Node's ICU list can
  // differ from the browser's — set it client-side after mount.
  useEffect(() => {
    if (isEdit) return;
    const select = timezoneRef.current;
    if (!select) return;
    const btz = browserTimeZone();
    if (!timeZones.includes(btz)) {
      const option = document.createElement("option");
      option.value = btz;
      option.text = btz;
      select.appendChild(option);
    }
    select.value = btz;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit]);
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
      setState(
        await (isEdit
          ? updateProperty(state, formData)
          : createProperty(state, formData)),
      );
    });
  };

  const onNameChange = (name: string) => {
    if (!isEdit && !slugEditedRef.current) {
      setSlug(generateSlug(name));
    }
  };

  const onSlugChange = (value: string) => {
    slugEditedRef.current = true;
    setSlug(value);
    if (isEdit && property) {
      setSlugWarning(value !== property.slug);
    }
  };

  const describedBy = (id: string, hasHint: boolean) =>
    errors[id]?.[0] ? `${id}-error` : hasHint ? `${id}-hint` : undefined;

  return (
    <form
      ref={formRef}
      className="mt-6 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {isEdit && <input type="hidden" name="property_id" value={property.id} />}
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
          maxLength={100}
          defaultValue={property?.name ?? ""}
          onChange={(event) => onNameChange(event.target.value)}
          className={inputClass}
          {...fieldProps("name")}
        />
      </Field>

      <Field
        id="slug"
        label={t("slugLabel")}
        error={errors.slug?.[0] && t(errors.slug[0])}
        hint={t("slugHint")}
      >
        <input
          id="slug"
          name="slug"
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          maxLength={60}
          value={slug}
          onChange={(event) => onSlugChange(event.target.value)}
          className={inputClass}
          aria-invalid={errors.slug?.[0] ? true : undefined}
          aria-describedby={describedBy("slug", true)}
        />
      </Field>
      {slugWarning && (
        <p role="status" className="text-sm text-amber-700 dark:text-amber-400">
          {t("slugWarning")}
        </p>
      )}

      <Field
        id="address"
        label={t("addressLabel")}
        error={errors.address?.[0] && t(errors.address[0])}
      >
        <input
          id="address"
          name="address"
          type="text"
          autoComplete="street-address"
          maxLength={200}
          defaultValue={property?.address ?? ""}
          className={inputClass}
          {...fieldProps("address")}
        />
      </Field>

      <Field
        id="city"
        label={t("cityLabel")}
        error={errors.city?.[0] && t(errors.city[0])}
      >
        <input
          id="city"
          name="city"
          type="text"
          maxLength={100}
          defaultValue={property?.city ?? ""}
          className={inputClass}
          {...fieldProps("city")}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field
          id="lat"
          label={t("latLabel")}
          error={errors.lat?.[0] && t(errors.lat[0])}
        >
          <input
            id="lat"
            name="lat"
            type="text"
            inputMode="decimal"
            defaultValue={property?.lat ?? ""}
            className={inputClass}
            {...fieldProps("lat")}
          />
        </Field>
        <Field
          id="lng"
          label={t("lngLabel")}
          error={errors.lng?.[0] && t(errors.lng[0])}
        >
          <input
            id="lng"
            name="lng"
            type="text"
            inputMode="decimal"
            defaultValue={property?.lng ?? ""}
            className={inputClass}
            {...fieldProps("lng")}
          />
        </Field>
      </div>

      <Field
        id="timezone"
        label={t("timezoneLabel")}
        error={errors.timezone?.[0] && t(errors.timezone[0])}
      >
        <select
          id="timezone"
          name="timezone"
          required
          ref={timezoneRef}
          defaultValue={isEdit ? property.timezone : undefined}
          className={inputClass}
          {...fieldProps("timezone")}
        >
          {timeZones.map((tz) => (
            <option key={tz} value={tz}>
              {tz}
            </option>
          ))}
        </select>
      </Field>

      <Field
        id="default_locale"
        label={t("localeLabel")}
        error={errors.default_locale?.[0] && t(errors.default_locale[0])}
      >
        <select
          id="default_locale"
          name="default_locale"
          required
          defaultValue={property?.defaultLocale ?? uiLocale}
          className={inputClass}
          {...fieldProps("default_locale")}
        >
          {locales.map((locale) => (
            <option key={locale} value={locale}>
              {localeNames[locale]}
            </option>
          ))}
        </select>
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field
          id="checkin_time"
          label={t("checkinLabel")}
          error={errors.checkin_time?.[0] && t(errors.checkin_time[0])}
        >
          <input
            id="checkin_time"
            name="checkin_time"
            type="time"
            defaultValue={property?.checkinTime ?? ""}
            className={inputClass}
            {...fieldProps("checkin_time")}
          />
        </Field>
        <Field
          id="checkout_time"
          label={t("checkoutLabel")}
          error={errors.checkout_time?.[0] && t(errors.checkout_time[0])}
        >
          <input
            id="checkout_time"
            name="checkout_time"
            type="time"
            defaultValue={property?.checkoutTime ?? ""}
            className={inputClass}
            {...fieldProps("checkout_time")}
          />
        </Field>
      </div>

      {!isEdit && (
        <Field id="template" label={t("templateLabel")}>
          <select
            id="template"
            name="template"
            defaultValue=""
            className={inputClass}
          >
            <option value="">{t("templateNone")}</option>
            <option value="apartment">{tPacks("apartment")}</option>
            <option value="house">{tPacks("house")}</option>
          </select>
        </Field>
      )}

      <Field
        id="wifi_ssid"
        label={t("wifiSsidLabel")}
        error={errors.wifi_ssid?.[0] && t(errors.wifi_ssid[0])}
        hint={t("wifiSsidHint")}
      >
        <input
          id="wifi_ssid"
          name="wifi_ssid"
          type="text"
          maxLength={32}
          defaultValue={property?.wifiSsid ?? ""}
          className={inputClass}
          aria-invalid={errors.wifi_ssid?.[0] ? true : undefined}
          aria-describedby={describedBy("wifi_ssid", true)}
        />
      </Field>

      <Button
        type="submit"
        disabled={pending || !hydrated}
        className="min-h-11 w-full text-base"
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
