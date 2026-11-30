import { describe, expect, expectTypeOf, it } from "vitest";

import { createClient } from "@/lib/supabase/client";
import type { Tables, TablesInsert } from "@/lib/supabase/database.types";

expectTypeOf<Tables<"stays">["status"]>().toEqualTypeOf<
  "active" | "cancelled" | "expired"
>();
expectTypeOf<Tables<"properties">["slug"]>().toEqualTypeOf<string>();
// Generated columns are not writable.
expectTypeOf<
  TablesInsert<"knowledge_chunks">["tsv"]
>().toEqualTypeOf<undefined>();
expectTypeOf<
  TablesInsert<"knowledge_chunks">["tsv"]
>().not.toEqualTypeOf<string>();

function typedClientAcceptsOnlyRealTables() {
  const client = createClient();
  client.from("properties");
  // @ts-expect-error unknown table names are rejected
  client.from("nope");
}

void typedClientAcceptsOnlyRealTables;

describe("database types", () => {
  it("type assertions are checked by pnpm typecheck", () => {
    expect(true).toBe(true);
  });
});
