"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";

import {
  clearWifiPassword,
  setWifiPassword,
  type WifiFormState,
} from "../actions";

const initialState: WifiFormState = { status: "idle" };

export function WifiPasswordField({
  propertyId,
  hasPassword: hasPasswordProp,
}: {
  propertyId: string;
  hasPassword: boolean;
}) {
  const t = useTranslations("properties");
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState(initialState);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [hasPassword, setHasPassword] = useState(hasPasswordProp);
  const [editing, setEditing] = useState(!hasPasswordProp);

  const passwordError = state.fieldErrors?.password?.[0];
  const showInput = editing || !hasPassword;

  const submit = (clear: boolean) => {
    const form = formRef.current;
    if (!form || pending) return;
    const formData = new FormData(form);
    startTransition(async () => {
      const next = clear
        ? await clearWifiPassword(state, formData)
        : await setWifiPassword(state, formData);
      setState(next);
      if (next.status === "success") {
        setHasPassword(!clear);
        setEditing(false);
        if (clear) {
          form.reset();
        }
      }
    });
  };

  return (
    <form
      ref={formRef}
      className="border-border mt-6 space-y-3 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit(false);
      }}
    >
      <input type="hidden" name="property_id" value={propertyId} />
      <h2 className="font-medium">{t("wifiTitle")}</h2>
      {state.formError && (
        <p role="alert" className="text-destructive text-sm">
          {t(state.formError)}
        </p>
      )}
      {state.status === "success" && (
        <p role="status" className="text-sm text-green-700 dark:text-green-400">
          {t("wifiSaved")}
        </p>
      )}
      {hasPassword && !showInput ? (
        <p className="text-muted-foreground text-sm">{t("wifiPasswordSet")}</p>
      ) : (
        <div className="space-y-2">
          <label htmlFor="password" className="block text-sm font-medium">
            {t("wifiPasswordLabel")}
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="off"
            minLength={8}
            maxLength={63}
            aria-invalid={passwordError ? true : undefined}
            aria-describedby={
              passwordError ? "password-error" : "password-hint"
            }
            className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 min-h-11 w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-3"
          />
          {passwordError ? (
            <p id="password-error" className="text-destructive text-sm">
              {t(passwordError)}
            </p>
          ) : (
            <p id="password-hint" className="text-muted-foreground text-sm">
              {t("wifiPasswordHint")}
            </p>
          )}
        </div>
      )}
      <div className="flex gap-2">
        {hasPassword && !showInput ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1"
            onClick={() => setEditing(true)}
          >
            {t("wifiReplace")}
          </Button>
        ) : (
          <Button
            type="submit"
            className="min-h-11 flex-1"
            disabled={pending || !hydrated}
            onClick={(event) => {
              event.preventDefault();
              submit(false);
            }}
          >
            {t("wifiSave")}
          </Button>
        )}
        {hasPassword && (
          <Button
            type="button"
            variant="destructive"
            className="min-h-11 flex-1"
            disabled={pending}
            onClick={() => submit(true)}
          >
            {t("wifiClear")}
          </Button>
        )}
      </div>
    </form>
  );
}
