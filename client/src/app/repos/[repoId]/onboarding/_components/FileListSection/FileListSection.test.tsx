import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { OnboardingFileItem } from "@devdigest/shared";
import onboarding from "../../../../../../../messages/en/onboarding.json";
import { FileListSection } from "./FileListSection";

const items: OnboardingFileItem[] = [
  { path: "src/server.ts", kind: "file", reason: "App bootstrap" },
  { path: "src/api", kind: "dir", reason: "Routes" },
];

const renderIt = (list: OnboardingFileItem[], numbered = false) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ onboarding }}>
      <FileListSection items={list} repoFullName="o/r" sha="abc" numbered={numbered} />
    </NextIntlClientProvider>,
  );

const open = vi.fn();
beforeEach(() => {
  open.mockReset();
  vi.stubGlobal("open", open);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("FileListSection", () => {
  it("shows path and reason, numbers the reading path and opens GitHub at the commit", () => {
    renderIt(items, true);
    expect(screen.getByText("src/server.ts")).toBeInTheDocument();
    expect(screen.getByText("App bootstrap")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open src/server.ts" }));
    expect(open).toHaveBeenLastCalledWith("https://github.com/o/r/blob/abc/src/server.ts", "_blank", "noopener,noreferrer");
    fireEvent.click(screen.getByRole("button", { name: "Open src/api" }));
    expect(open).toHaveBeenLastCalledWith("https://github.com/o/r/tree/abc/src/api", "_blank", "noopener,noreferrer");
  });

  it("shows the not-enough-information message for an empty list, with no Open button", () => {
    renderIt([]);
    expect(screen.getByText("Not enough information in this repository for this section.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("renders backtick spans in reasons as inline code, grounded paths only, never markup", () => {
    const { container } = renderIt([
      { path: "src/server.ts", kind: "file", reason: "Uses the `apiFetch` helper, `src/server.ts` and `lib/ghost.ts` <b>x</b>" },
    ]);
    expect(screen.getByText("apiFetch").tagName).toBe("CODE");
    expect(screen.getByText("src/server.ts", { selector: "code" })).toBeInTheDocument();
    expect(container.textContent).toContain("lib/ghost.ts <b>x</b>");
    expect(container.querySelectorAll("code")).toHaveLength(2);
    expect(container.querySelector("b")).toBeNull();
    expect(container.textContent).not.toContain("`");
  });

  it("puts an icon before the path (folder for dir) and the reason after it in one row", () => {
    const { container } = renderIt(items);
    const rows = container.querySelectorAll("li");
    expect(rows[0]!.querySelector("svg.lucide-file")).not.toBeNull();
    expect(rows[1]!.querySelector("svg.lucide-folder")).not.toBeNull();
    expect(rows[0]!.textContent).toContain("src/server.ts — App bootstrap");
  });
});
