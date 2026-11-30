import "server-only";

import { createHmac } from "node:crypto";

export function hashStayCode(_code: string): string {
  void createHmac;
  throw new Error("Not implemented");
}
