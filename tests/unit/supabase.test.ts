import { describe, expect, it } from "vitest";

import { createClient as createBrowserClient } from "@/lib/supabase/client";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

describe("supabase factories", () => {
  it("browser factory returns a client with .from", () => {
    const client = createBrowserClient();
    expect(typeof client.from).toBe("function");
  });

  it("service-role factory returns a client with .from", () => {
    const client = createServiceRoleClient();
    expect(typeof client.from).toBe("function");
  });
});
