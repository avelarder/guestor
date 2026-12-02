"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";

import { Button } from "@/components/ui/button";

import {
  requestMagicLink,
  signInWithGoogle,
  type SignInFormState,
} from "../actions";

const initialState: SignInFormState = { status: "idle" };

const errorParamKeys: Record<string, string> = {
  link_invalid: "errorLinkInvalid",
  account_disabled: "errorAccountDisabled",
  oauth_failed: "errorOauthFailed",
};

export function SignInForm({ error, next }: { error?: string; next?: string }) {
  const t = useTranslations("auth");
  const [state, formAction, pending] = useActionState(
    requestMagicLink,
    initialState,
  );

  if (state.status === "sent") {
    return (
      <div
        role="status"
        className="border-border bg-muted/50 mt-6 rounded-lg border p-4"
      >
        <p className="font-medium">{t("checkEmailTitle")}</p>
        <p className="text-muted-foreground mt-1 text-sm">
          {t("checkEmailBody")}
        </p>
      </div>
    );
  }

  const emailError = state.fieldErrors?.email?.[0];
  const paramErrorKey = error ? errorParamKeys[error] : undefined;
  const formError = paramErrorKey
    ? t(paramErrorKey)
    : state.formError
      ? t(state.formError)
      : null;

  return (
    <div className="mt-6 space-y-4">
      {formError && (
        <p role="alert" className="text-destructive text-sm">
          {formError}
        </p>
      )}
      <form action={formAction} className="space-y-2">
        <input type="hidden" name="next" value={next ?? ""} />
        <label htmlFor="email" className="block text-sm font-medium">
          {t("emailLabel")}
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? "email-error" : undefined}
          className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 min-h-11 w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-3"
        />
        {emailError && (
          <p id="email-error" className="text-destructive text-sm">
            {t(emailError)}
          </p>
        )}
        <Button
          type="submit"
          disabled={pending}
          className="min-h-11 w-full text-base"
        >
          {t("sendMagicLink")}
        </Button>
      </form>
      <p className="text-muted-foreground text-center text-sm">{t("or")}</p>
      <form action={signInWithGoogle}>
        <input type="hidden" name="next" value={next ?? ""} />
        <Button
          type="submit"
          variant="outline"
          className="min-h-11 w-full text-base"
        >
          {t("continueWithGoogle")}
        </Button>
      </form>
    </div>
  );
}
