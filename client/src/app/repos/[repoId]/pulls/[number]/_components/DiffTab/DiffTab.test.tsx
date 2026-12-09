import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PrFile } from "@devdigest/shared";
import prReview from "../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../messages/en/shell.json";
import evalCases from "../../../../../../../../messages/en/evalCases.json";
import { DiffTab } from "./DiffTab";

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }));

const patch = (text: string) => `@@ -0,0 +1,1 @@\n+${text}`;
const files: PrFile[] = [
  { path: "README.md", additions: 1, deletions: 0, patch: patch("docs line") },
  { path: "pnpm-lock.yaml", additions: 1, deletions: 0, patch: patch("lock line") },
  { path: "src/a.ts", additions: 1, deletions: 0, patch: patch("alpha line") },
  { path: "vitest.config.ts", additions: 1, deletions: 0, patch: patch("wiring line") },
  { path: "test/a.test.ts", additions: 1, deletions: 0, patch: patch("tests line") },
];
const sdFile = (path: string) => ({ path, additions: 1, deletions: 0, finding_lines: [] });
const smartDiff = {
  groups: [
    { role: "core", files: [sdFile("src/a.ts")] },
    { role: "tests", files: [sdFile("test/a.test.ts")] },
    { role: "wiring", files: [sdFile("vitest.config.ts")] },
    { role: "docs", files: [sdFile("README.md")] },
    { role: "boilerplate", files: [sdFile("pnpm-lock.yaml")] },
  ],
  split_suggestion: { too_big: false, total_lines: 5, proposed_splits: [] },
};
const finding = (over: Record<string, unknown> = {}) => ({
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Boom finding",
  file: "src/a.ts",
  start_line: 1,
  end_line: 1,
  rationale: "Because reasons",
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
  ...over,
});
const reviewWith = (findings: unknown[]) => [
  { id: "r1", pr_id: "p1", agent_id: "a1", run_id: "run1", kind: "review", findings },
];

let reviews: unknown[] = [];
beforeEach(() => {
  reviews = [];
  fetchMock.mockReset();
  fetchMock.mockImplementation((input, init) => {
    const url = String(input);
    if (init?.method === "POST" && url.includes("/findings/")) return json({ finding: finding() });
    if (url.endsWith("/smart-diff")) return json(smartDiff);
    if (url.endsWith("/reviews")) return json(reviews);
    if (url.endsWith("/comments")) return json([]);
    if (url.includes("/eval-cases/links")) return json([]);
    return json({});
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ prReview, shell, evalCases }}>
        <DiffTab prId="p1" filesCount={files.length} files={files} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
const headers = () => screen.getAllByTestId("diff-group-header");

describe("DiffTab smart diff", () => {
  it("shows the five role groups in order with file counts, lock file under Boilerplate", async () => {
    mount();
    await waitFor(() => expect(headers()).toHaveLength(5));
    const text = headers().map((h) => h.textContent ?? "");
    expect(["Core", "Tests", "Wiring", "Docs", "Boilerplate"].map((l, i) => text[i]!.startsWith(l))).toEqual([true, true, true, true, true]);
    expect(text[4]).toContain("1 file");
    expect(text[4]).not.toContain("1 files");
    expect(headers()[4]!.parentElement!.textContent).toContain("pnpm-lock.yaml");
  });

  it("collapses docs and boilerplate files, keeps a small core file expanded", async () => {
    mount();
    await waitFor(() => expect(headers()).toHaveLength(5));
    expect(screen.getByText("alpha line")).toBeTruthy();
    expect(screen.queryByText("docs line")).toBeNull();
    expect(screen.queryByText("lock line")).toBeNull();
  });

  it("each group has a colour marker and collapses/expands from its header", async () => {
    mount();
    await waitFor(() => expect(headers()).toHaveLength(5));
    const markers = screen.getAllByTestId("group-role-marker").map((m) => m.style.background);
    expect(new Set(markers).size).toBe(5); // every role has its own colour
    const coreToggle = within(headers()[0]!).getByRole("button");
    expect(coreToggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(coreToggle);
    expect(coreToggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("src/a.ts")).toBeNull();
    expect(screen.getByText("test/a.test.ts")).toBeTruthy(); // other groups untouched
    fireEvent.click(coreToggle);
    expect(screen.getByText("alpha line")).toBeTruthy();
  });

  it("with reviews: the group header counts findings per severity and the file card has a dot", async () => {
    reviews = reviewWith([finding(), finding({ id: "f2", start_line: 1 }), finding({ id: "f3", severity: "SUGGESTION" })]);
    mount();
    const crit = await screen.findByTestId("group-severity-CRITICAL");
    expect(crit.textContent).toBe("2");
    expect(crit.getAttribute("aria-label")).toBe("2 blocker");
    expect(screen.getByTestId("group-severity-SUGGESTION").textContent).toBe("1");
    expect(screen.queryByTestId("group-severity-WARNING")).toBeNull();
    expect(screen.getAllByTestId("file-finding-dot")).toHaveLength(1);
    expect(screen.getByTestId("line-finding-label").textContent).toBe("blocker");
  });

  it("finding cards show under the line by default; the card header collapses it", async () => {
    reviews = reviewWith([finding()]);
    mount();
    expect(await screen.findByText("Because reasons")).toBeTruthy();
    expect(screen.getByText("Hide comments (1)")).toBeTruthy();
    fireEvent.click(screen.getByText("Boom finding"));
    expect(screen.queryByText("Because reasons")).toBeNull();
    expect(screen.getByText("Boom finding")).toBeTruthy();
  });

  it("Original order toggle shows GitHub order without group headers, and back", async () => {
    mount();
    await waitFor(() => expect(headers()).toHaveLength(5));
    expect(screen.getByRole("button", { name: "Smart order" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expect(screen.getByRole("button", { name: "Original order" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryAllByTestId("diff-group-header")).toHaveLength(0);
    const paths = screen.getAllByText(/\.(md|yaml|ts)$/).map((e) => e.textContent);
    expect(paths).toEqual(files.map((f) => f.path));
    fireEvent.click(screen.getByRole("button", { name: "Smart order" }));
    expect(headers()).toHaveLength(5);
  });

  it("Dismiss posts to /findings/:id/dismiss", async () => {
    reviews = reviewWith([finding()]);
    mount();
    fireEvent.click(await screen.findByText("Dismiss"));
    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([u, i]) => String(u).endsWith("/findings/f1/dismiss") && i?.method === "POST");
      expect(call).toBeTruthy();
    });
  });

  it("no reviews → 'Review not run yet' and no counters or dots", async () => {
    mount();
    await waitFor(() => expect(headers()).toHaveLength(5));
    expect(await screen.findByText("Review not run yet")).toBeTruthy();
    expect(screen.queryByTestId("group-finding-count")).toBeNull();
    expect(screen.queryByTestId("file-finding-dot")).toBeNull();
  });

  it("Hide comments hides finding cards and the outside block; bars and labels stay", async () => {
    reviews = reviewWith([finding(), finding({ id: "f9", title: "Far away", start_line: 99 })]);
    mount();
    expect(await screen.findByText("Far away")).toBeTruthy();
    expect(screen.getByText("Findings on lines outside this diff")).toBeTruthy();
    fireEvent.click(screen.getByText("Hide comments (2)"));
    expect(screen.queryByText("Far away")).toBeNull();
    expect(screen.queryByText("Findings on lines outside this diff")).toBeNull();
    expect(screen.queryByText("Because reasons")).toBeNull();
    expect(screen.getByTestId("line-finding-label")).toBeTruthy();
    expect(screen.getByTestId("line-finding-bar")).toBeTruthy();
    fireEvent.click(screen.getByText("Show comments (2)"));
    expect(screen.getByText("Far away")).toBeTruthy();
  });

  it("a severity counter filters the group's files; clicking it again clears the filter", async () => {
    // Core lists two files (the other three PR files fall into core too, A9):
    // a CRITICAL finding on one, a WARNING on the other.
    const twoInCore = { ...smartDiff, groups: [{ role: "core", files: [sdFile("src/a.ts"), sdFile("test/a.test.ts")] }] };
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/smart-diff")) return json(twoInCore);
      if (url.endsWith("/reviews")) return json(reviews);
      return json(url.endsWith("/comments") || url.includes("/eval-cases/links") ? [] : {});
    });
    reviews = reviewWith([finding(), finding({ id: "f2", severity: "WARNING", file: "test/a.test.ts" })]);
    mount();
    const crit = await screen.findByTestId("group-severity-CRITICAL");
    expect(crit.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(crit);
    expect(crit.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText("test/a.test.ts")).toBeNull();
    expect(screen.getByText("src/a.ts")).toBeTruthy();
    expect(headers()[0]!.textContent).toContain("1 of 5 files");
    fireEvent.click(crit);
    expect(screen.getByText("test/a.test.ts")).toBeTruthy();
    expect(headers()[0]!.textContent).toContain("5 files");
    expect(headers()[0]!.textContent).not.toContain("of 5");
  });
});

describe("DiffTab focus (deep link)", () => {
  const scrollIntoView = vi.fn();
  beforeEach(() => {
    scrollIntoView.mockReset();
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  function mountFocused(focus: { path: string; line: number | null }, onFocusApplied: () => void) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={{ prReview, shell, evalCases }}>
          <DiffTab
            prId="p1"
            filesCount={files.length}
            files={files}
            focus={focus}
            onFocusApplied={onFocusApplied}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  }

  it("opens a docs-group file (collapsed by default) after Smart Diff resolves and applies the focus once", async () => {
    const applied = vi.fn();
    mountFocused({ path: "README.md", line: 1 }, applied);
    // Smart Diff groups are on screen (the flat list shown while it loads has no group headers).
    await waitFor(() => expect(screen.getAllByTestId("diff-group-header")).toHaveLength(5));
    expect(screen.getByText("docs line")).toBeTruthy();
    expect(screen.queryByText("lock line")).toBeNull();
    await waitFor(() => expect(applied).toHaveBeenCalledTimes(1));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("shows the note for a line that is not in the diff", async () => {
    mountFocused({ path: "README.md", line: 40 }, vi.fn());
    const note = await screen.findByRole("note");
    expect(note.textContent).toBe("Line 40 is not part of this PR's diff");
  });
});
