"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";

import { signOut } from "../actions";

export function AdminHeader() {
  const t = useTranslations("auth");
  return (
    <header className="border-border mt-14 flex items-center justify-between gap-4 border-b px-4 pb-3">
      <Link
        href="/admin"
        className="inline-flex min-h-11 items-center font-medium"
      >
        {t("adminArea")}
      </Link>
      <form action={signOut}>
        <Button type="submit" variant="outline" className="min-h-11">
          {t("signOut")}
        </Button>
      </form>
    </header>
  );
}
