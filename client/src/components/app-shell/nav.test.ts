import { describe, expect, it } from "vitest";
import { NAV, resolveHref } from "@devdigest/ui";

describe("sidebar NAV", () => {
  it("has Project Context in the WORKSPACE group, routed to the active repo", () => {
    const workspace = NAV.find((g) => g.section === "WORKSPACE");
    const item = workspace?.items.find((i) => i.key === "context");
    expect(item?.label).toBe("Project Context");
    expect(item?.href).toBe("/repos/:repoId/context");
    expect(resolveHref(item!.href, "r1")).toBe("/repos/r1/context");
  });
});
