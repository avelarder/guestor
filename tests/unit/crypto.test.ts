import { describe, expect, it } from "vitest";

import { hashStayCode } from "@/lib/crypto";

describe("crypto stubs", () => {
  it("hashStayCode throws Not implemented", () => {
    expect(() => hashStayCode("123456")).toThrow("Not implemented");
  });
});
