"use client";

import { Button } from "@/components/ui/button";

export function ThrowButton() {
  return (
    <Button
      onClick={() => {
        throw new Error("Sentry client test");
      }}
    >
      Throw client error
    </Button>
  );
}
