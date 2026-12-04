"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";

import { regenerateStayCode, type StayFormState } from "../actions";
import { StayCodePanel } from "./stay-code-panel";

const initialState: StayFormState = { status: "idle" };

export function RegenerateCodeDialog({
  propertyId,
  stayId,
  guestPhone,
  propertyName,
  guestUrl,
  checkIn,
  checkOut,
}: {
  propertyId: string;
  stayId: string;
  guestPhone: string | null;
  propertyName: string;
  guestUrl: string;
  checkIn: string;
  checkOut: string;
}) {
  const t = useTranslations("stays");
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState(initialState);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);

  const submit = () => {
    const form = formRef.current;
    if (!form || pending) return;
    const formData = new FormData(form);
    startTransition(async () => {
      setState(await regenerateStayCode(state, formData));
    });
  };

  const close = () => {
    setOpen(false);
    setState(initialState);
    router.refresh();
  };

  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        onClick={() => setOpen(true)}
      >
        {t("regenerateButton")}
      </Button>
    );
  }

  return (
    <form
      ref={formRef}
      role="dialog"
      aria-label={t("regenerateTitle")}
      className="border-border mt-3 w-full space-y-3 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <input type="hidden" name="property_id" value={propertyId} />
      <input type="hidden" name="stay_id" value={stayId} />
      {state.status === "success" && state.code ? (
        <>
          <StayCodePanel
            code={state.code}
            guestPhone={guestPhone}
            propertyName={propertyName}
            guestUrl={guestUrl}
            checkIn={checkIn}
            checkOut={checkOut}
          />
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full"
            onClick={close}
          >
            {t("done")}
          </Button>
        </>
      ) : (
        <>
          <h3 className="font-medium">{t("regenerateTitle")}</h3>
          <p className="text-muted-foreground text-sm">
            {t("regenerateDescription")}
          </p>
          {state.formError && (
            <p role="alert" className="text-destructive text-sm">
              {t(state.formError)}
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Button
              type="submit"
              className="min-h-11"
              disabled={pending || !hydrated}
              onClick={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              {t("regenerateConfirmButton")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={pending}
              onClick={close}
            >
              {t("cancel")}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}
