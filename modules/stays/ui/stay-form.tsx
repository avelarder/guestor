"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition, type ReactNode } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";

import { createStay, type StayFormState } from "../actions";
import { formatStayDate } from "../schema";
import { StayCodePanel } from "./stay-code-panel";

const initialState: StayFormState = { status: "idle" };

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

export function StayForm({
  propertyId,
  propertyName,
  guestUrl,
  locale,
}: {
  propertyId: string;
  propertyName: string;
  guestUrl: string;
  locale: string;
}) {
  const t = useTranslations("stays");
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState(initialState);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [guestPhone, setGuestPhone] = useState<string | null>(null);
  const [dates, setDates] = useState<{ checkIn: string; checkOut: string }>({
    checkIn: "",
    checkOut: "",
  });

  const errors = state.fieldErrors ?? {};
  const fieldProps = (id: string) => ({
    "aria-invalid": errors[id]?.[0] ? true : undefined,
    "aria-describedby": errors[id]?.[0]
      ? `${id}-error`
      : id === "guest_phone"
        ? `${id}-hint`
        : undefined,
  });
  const e = (key: string) => (errors[key]?.[0] ? t(errors[key][0]) : undefined);

  const submit = () => {
    const form = formRef.current;
    if (!form || pending) return;
    const formData = new FormData(form);
    const phone = String(formData.get("guest_phone") ?? "").trim();
    const checkIn = String(formData.get("check_in") ?? "");
    const checkOut = String(formData.get("check_out") ?? "");
    startTransition(async () => {
      const next = await createStay(state, formData);
      setState(next);
      if (next.status === "success") {
        setGuestPhone(phone === "" ? null : phone);
        setDates({
          checkIn: formatStayDate(`${checkIn}T00:00:00Z`, locale, "UTC"),
          checkOut: formatStayDate(`${checkOut}T00:00:00Z`, locale, "UTC"),
        });
      }
    });
  };

  if (state.status === "success" && state.code) {
    return (
      <div className="mt-6 space-y-4">
        <StayCodePanel
          code={state.code}
          guestPhone={guestPhone}
          propertyName={propertyName}
          guestUrl={guestUrl}
          checkIn={dates.checkIn}
          checkOut={dates.checkOut}
        />
        <Link
          href={`/admin/properties/${propertyId}/stays`}
          className={cn(buttonVariants(), "min-h-11 w-full text-base")}
        >
          {t("done")}
        </Link>
      </div>
    );
  }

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
      {state.formError && (
        <p role="alert" className="text-destructive text-sm">
          {t(state.formError)}
        </p>
      )}
      <Field id="check_in" label={t("checkInLabel")} error={e("check_in")}>
        <input
          id="check_in"
          name="check_in"
          type="date"
          required
          className={inputClass}
          {...fieldProps("check_in")}
        />
      </Field>
      <Field id="check_out" label={t("checkOutLabel")} error={e("check_out")}>
        <input
          id="check_out"
          name="check_out"
          type="date"
          required
          className={inputClass}
          {...fieldProps("check_out")}
        />
      </Field>
      <Field
        id="guest_name"
        label={t("guestNameLabel")}
        error={e("guest_name")}
      >
        <input
          id="guest_name"
          name="guest_name"
          type="text"
          maxLength={100}
          autoComplete="off"
          className={inputClass}
          {...fieldProps("guest_name")}
        />
      </Field>
      <Field
        id="guest_phone"
        label={t("guestPhoneLabel")}
        error={e("guest_phone")}
        hint={t("guestPhoneHint")}
      >
        <input
          id="guest_phone"
          name="guest_phone"
          type="tel"
          maxLength={20}
          autoComplete="off"
          className={inputClass}
          {...fieldProps("guest_phone")}
        />
      </Field>
      <Button
        type="submit"
        className="min-h-11 w-full"
        disabled={pending || !hydrated}
      >
        {pending ? t("creating") : t("create")}
      </Button>
    </form>
  );
}
