import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ContextDocList } from "./ContextDocList";
import type { ContextDocListLabels, ContextDocRow } from "./types";

const labels: ContextDocListLabels = {
  filterPlaceholder: "Filter documents…",
  noMatch: "No match",
  empty: "Nothing",
  dragHandle: (p) => `Drag ${p}`,
  preview: "Preview",
  previewAria: (p) => `Preview ${p}`,
  loading: "Loading",
  loadError: "Load error",
  tokens: (n) => `${n} tokens`,
  via: (n) => `via ${n}`,
  uncountable: "n/a",
  types: { specs: "Specs", docs: "Docs", insights: "Insights", other: "Other" },
  states: { outside_roots: "outside context roots", missing: "file missing" },
};
const row = (path: string, extra: Partial<ContextDocRow> = {}): ContextDocRow => ({
  path,
  type: "docs",
  tokens: 5,
  attached: false,
  readOnly: false,
  state: "ok",
  ...extra,
});
const ROWS = [
  row("docs/a.md", { attached: true }),
  row("docs/b.md", { attached: true }),
  row("docs/c.md", { attached: true, readOnly: true, via: "Sec" }),
  row("docs/d.md"),
];

const onChange = vi.fn();
const fetchMock = vi.fn<typeof fetch>();

const renderList = (rows = ROWS) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ContextDocList rows={rows} repoId="r1" onChange={onChange} labels={labels} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  onChange.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ContextDocList", () => {
  it("shows checkbox, path, type badge, tokens, Preview and a handle per row; inherited rows are read-only", () => {
    renderList();
    const first = screen.getAllByTestId("context-doc-row")[0]!;
    expect(within(first).getByRole("checkbox", { name: "docs/a.md" })).toBeChecked();
    expect(within(first).getByText("Docs")).toBeInTheDocument();
    expect(within(first).getByText("5 tokens")).toBeInTheDocument();
    expect(within(first).getByRole("button", { name: "Preview docs/a.md" })).toBeInTheDocument();
    expect(within(first).getByRole("button", { name: "Drag docs/a.md" })).toBeEnabled();
    expect(screen.getByText("via Sec")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "docs/c.md" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Drag docs/c.md" })).toBeDisabled();
  });

  it("Space/click ticks a row and Alt+ArrowDown moves it", () => {
    renderList();
    fireEvent.click(screen.getByRole("checkbox", { name: "docs/d.md" }));
    expect(onChange).toHaveBeenLastCalledWith(["docs/a.md", "docs/b.md", "docs/d.md"]);
    fireEvent.keyDown(screen.getByRole("button", { name: "Drag docs/a.md" }), { key: "ArrowDown", altKey: true });
    expect(onChange).toHaveBeenLastCalledWith(["docs/b.md", "docs/a.md"]);
  });

  it("filtering hides rows and disables reordering", () => {
    renderList();
    fireEvent.change(screen.getByLabelText("Filter documents…"), { target: { value: "docs/b" } });
    expect(screen.getAllByTestId("context-doc-row")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Drag docs/b.md" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Filter documents…"), { target: { value: "zzz" } });
    expect(screen.getByText("No match")).toBeInTheDocument();
  });

  it("a filter matching every row still disables reordering", () => {
    renderList();
    fireEvent.change(screen.getByLabelText("Filter documents…"), { target: { value: "md" } });
    expect(screen.getAllByTestId("context-doc-row")).toHaveLength(ROWS.length);
    expect(screen.getByRole("button", { name: "Drag docs/a.md" })).toBeDisabled();
  });

  it("warns about attached paths outside the roots", () => {
    renderList([row("docs/x.md", { attached: true, state: "outside_roots" })]);
    expect(screen.getByText(/outside context roots/)).toBeInTheDocument();
  });

  it("Preview opens a modal with the rendered Markdown and no raw HTML", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ path: "docs/a.md", type: "docs", content: "# Heading\n\n<script>alert(1)</script>", tokens: 5, uncommitted: false }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    renderList();
    fireEvent.click(screen.getByRole("button", { name: "Preview docs/a.md" }));
    expect(await screen.findByRole("heading", { name: "Heading" })).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByText("docs/a.md")).toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
  });
});
