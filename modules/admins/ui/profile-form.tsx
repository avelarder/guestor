"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";

import { updateProfile, type ProfileFormState } from "../actions";

const initialState: ProfileFormState = { status: "idle" };

export function ProfileForm({
  defaultName,
  defaultPhone,
}: {
  defaultName: string;
  defaultPhone: string;
}) {
  const t = useTranslations("adminProfile");
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState(initialState);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();

  const submit = () => {
    const form = formRef.current;
    if (!form || pending) return;
    const formData = new FormData(form);
    startTransition(async () => {
      setState(await updateProfile(state, formData));
    });
  };

  const nameError = state.fieldErrors?.name?.[0];
  const phoneError = state.fieldErrors?.phone?.[0];

  return (
    <form
      ref={formRef}
      className="mt-6 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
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
      <div className="space-y-2">
        <label htmlFor="name" className="block text-sm font-medium">
          {t("nameLabel")}
        </label>
        <input
          id="name"
          name="name"
          type="text"
          autoComplete="name"
          required
          maxLength={100}
          defaultValue={defaultName}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? "name-error" : undefined}
          className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 min-h-11 w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-3"
        />
        {nameError && (
          <p id="name-error" className="text-destructive text-sm">
            {t(nameError)}
          </p>
        )}
      </div>
      <div className="space-y-2">
        <label htmlFor="phone" className="block text-sm font-medium">
          {t("phoneLabel")}
        </label>
        <input
          id="phone"
          name="phone"
          type="tel"
          autoComplete="tel"
          defaultValue={defaultPhone}
          aria-invalid={phoneError ? true : undefined}
          aria-describedby={phoneError ? "phone-error" : "phone-hint"}
          className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 min-h-11 w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-3"
        />
        {phoneError ? (
          <p id="phone-error" className="text-destructive text-sm">
            {t(phoneError)}
          </p>
        ) : (
          <p id="phone-hint" className="text-muted-foreground text-sm">
            {t("phoneHint")}
          </p>
        )}
      </div>
      <Button
        type="submit"
        disabled={pending || !hydrated}
        className="min-h-11 w-full text-base"
        onClick={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {t("save")}
      </Button>
    </form>
  );
}
