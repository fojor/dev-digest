import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrFile } from "@/lib/types";
import shellMessages from "../../../../messages/en/shell.json";
import { DiffViewer } from "./DiffViewer";
import type { DiffFinding, DiffFindingsApi } from "../findings";

const fileA: PrFile = { path: "src/a.ts", additions: 1, deletions: 0, patch: "@@ -0,0 +1,1 @@\n+alpha line" };
const fileB: PrFile = { path: "src/b.ts", additions: 1, deletions: 0, patch: "@@ -0,0 +1,1 @@\n+beta line" };

function wrap(files: PrFile[]) {
  return (
    <NextIntlClientProvider locale="en" messages={{ shell: shellMessages }}>
      <DiffViewer files={files} />
    </NextIntlClientProvider>
  );
}

describe("DiffViewer keys", () => {
  afterEach(cleanup);

  it("keeps a collapsed file collapsed when files are reordered or filtered", () => {
    const { rerender } = render(wrap([fileA, fileB]));
    // Both small files auto-expand.
    expect(screen.getByText("alpha line")).toBeTruthy();
    expect(screen.getByText("beta line")).toBeTruthy();

    // Collapse A via its header.
    fireEvent.click(screen.getByText("src/a.ts"));
    expect(screen.queryByText("alpha line")).toBeNull();

    // Reorder: A stays collapsed, B stays open (index keys would swap them).
    rerender(wrap([fileB, fileA]));
    expect(screen.queryByText("alpha line")).toBeNull();
    expect(screen.getByText("beta line")).toBeTruthy();

    // Filter A out and back in at the front: B keeps its own (open) state.
    rerender(wrap([fileB]));
    expect(screen.getByText("beta line")).toBeTruthy();
  });

  it("renders files sharing a path without duplicate-key warnings", () => {
    const errors: unknown[][] = [];
    const orig = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args);
    };
    try {
      render(wrap([fileA, { ...fileA }]));
    } finally {
      console.error = orig;
    }
    expect(screen.getAllByText("src/a.ts")).toHaveLength(2);
    expect(errors.filter((e) => String(e[0]).includes("same key"))).toEqual([]);
  });
});

describe("DiffViewer focus", () => {
  const scrollIntoView = vi.fn();
  const focusFile: PrFile = {
    path: "docs/guide.md",
    additions: 2,
    deletions: 0,
    patch: "@@ -0,0 +10,2 @@\n+first doc line\n+second doc line",
  };
  const focusOn = (line: number | null) => ({
    path: "docs/guide.md",
    line,
    lineNote: `Line ${line} is not part of this diff`,
    scrollMarginTop: 60,
  });
  const view = (focus: ReturnType<typeof focusOn>, onFocusApplied: () => void, collapsed = true) => (
    <NextIntlClientProvider locale="en" messages={{ shell: shellMessages }}>
      <DiffViewer files={[fileA, focusFile]} defaultCollapsed={collapsed} focus={focus} onFocusApplied={onFocusApplied} />
    </NextIntlClientProvider>
  );

  beforeEach(() => {
    vi.useFakeTimers();
    scrollIntoView.mockReset();
    Element.prototype.scrollIntoView = scrollIntoView;
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("opens a collapsed focused file, scrolls once and reports once; other files stay collapsed", () => {
    const applied = vi.fn();
    render(view(focusOn(11), applied));
    expect(screen.getByText("second doc line")).toBeTruthy();
    expect(screen.queryByText("alpha line")).toBeNull();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "center" });
    expect(applied).toHaveBeenCalledTimes(1);
  });

  it("highlights the line for 3 seconds", () => {
    render(view(focusOn(11), vi.fn()));
    const row = () => document.querySelector('[data-focused="true"]');
    expect(row()?.textContent).toContain("second doc line");
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(row()).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(row()).toBeNull();
  });

  it("shows a note and no highlighted row when the line is not in the diff", () => {
    render(view(focusOn(99), vi.fn()));
    expect(screen.getByRole("note").textContent).toBe("Line 99 is not part of this diff");
    expect(document.querySelector('[data-focused="true"]')).toBeNull();
  });

  it("does not add a note for a file-only focus", () => {
    render(view(focusOn(null), vi.fn()));
    expect(screen.queryByRole("note")).toBeNull();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
  });
});

describe("DiffViewer findings", () => {
  afterEach(cleanup);

  const api = (items: DiffFinding[], show: boolean): DiffFindingsApi => ({
    items,
    show,
    severityLabels: { CRITICAL: "blocker", WARNING: "warning", SUGGESTION: "suggestion", INFO: "info" },
    outsideDiffTitle: "Outside this diff",
    fileDotLabel: "Has findings",
    renderFinding: (f) => <div>card {f.id}</div>,
  });
  const item = (over: Partial<DiffFinding> = {}): DiffFinding => ({
    id: "f1",
    path: "src/a.ts",
    line: 1,
    severity: "CRITICAL",
    muted: false,
    ...over,
  });
  const view = (findings: DiffFindingsApi, extra: { defaultCollapsed?: boolean } = {}) => (
    <NextIntlClientProvider locale="en" messages={{ shell: shellMessages }}>
      <DiffViewer files={[fileA]} findings={findings} {...extra} />
    </NextIntlClientProvider>
  );

  it("shows the severity label and bar on the line; the card only when show is on", () => {
    const { rerender } = render(view(api([item()], false)));
    expect(screen.getByTestId("line-finding-label").textContent).toBe("blocker");
    expect(screen.getByTestId("line-finding-bar")).toBeTruthy();
    expect(screen.queryByText("card f1")).toBeNull();
    rerender(view(api([item()], true)));
    expect(screen.getByText("card f1")).toBeTruthy();
  });

  it("renders a finding on a line outside the patch in the outside block", () => {
    render(view(api([item({ line: 50 })], true)));
    expect(screen.getByText("Outside this diff")).toBeTruthy();
    expect(screen.getByText("card f1")).toBeTruthy();
    expect(screen.queryByTestId("line-finding-label")).toBeNull();
    expect(screen.queryByTestId("line-finding-bar")).toBeNull();
  });

  it("shows the file dot for an active finding and not for a muted one", () => {
    const { rerender } = render(view(api([item()], false)));
    expect(screen.getByTestId("file-finding-dot")).toBeTruthy();
    rerender(view(api([item({ muted: true })], false)));
    expect(screen.queryByTestId("file-finding-dot")).toBeNull();
  });

  it("defaultCollapsed hides the lines until the header is clicked", () => {
    render(view(api([], false), { defaultCollapsed: true }));
    expect(screen.queryByText("alpha line")).toBeNull();
    fireEvent.click(screen.getByText("src/a.ts"));
    expect(screen.getByText("alpha line")).toBeTruthy();
  });
});
