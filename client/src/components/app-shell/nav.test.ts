import { describe, expect, it } from "vitest";
import { NAV, resolveHref } from "@devdigest/ui";
import { activeKeyFor } from "./helpers";

describe("sidebar NAV", () => {
  it("has Project Context in the WORKSPACE group, routed to the active repo", () => {
    const workspace = NAV.find((g) => g.section === "WORKSPACE");
    const item = workspace?.items.find((i) => i.key === "context");
    expect(item?.label).toBe("Project Context");
    expect(item?.href).toBe("/repos/:repoId/context");
    expect(resolveHref(item!.href, "r1")).toBe("/repos/r1/context");
  });

  it("puts Onboarding Tour between Pull Requests and Project Context and only activates on the tour route", () => {
    const workspace = NAV.find((g) => g.section === "WORKSPACE");
    expect(workspace?.items.map((i) => i.key)).toEqual(["pulls", "onboarding-tour", "context"]);
    const item = workspace?.items.find((i) => i.key === "onboarding-tour");
    expect(item?.label).toBe("Onboarding Tour");
    expect(resolveHref(item!.href, "r1")).toBe("/repos/r1/onboarding");
    expect(activeKeyFor("/repos/r1/onboarding")).toBe("onboarding-tour");
    expect(activeKeyFor("/onboarding")).toBe("");
    expect(activeKeyFor("/repos/r1/context")).toBe("context");
  });
});
