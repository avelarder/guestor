import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";

import { useHydrated } from "@/lib/use-hydrated";

function Probe() {
  return createElement("output", null, String(useHydrated()));
}

describe("useHydrated", () => {
  it("is false during server-side rendering", () => {
    expect(renderToStaticMarkup(createElement(Probe))).toBe(
      "<output>false</output>",
    );
  });
});
