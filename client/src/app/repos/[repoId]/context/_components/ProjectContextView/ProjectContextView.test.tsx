import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ContextDoc, ContextListing } from "@devdigest/shared";
import context from "../../../../../../../messages/en/context.json";
import shell from "../../../../../../../messages/en/shell.json";
import { ToastProvider } from "@/lib/toast";

const REPO = "11111111-1111-1111-1111-111111111111";
vi.mock("next/navigation", () => ({
  useParams: () => ({ repoId: "11111111-1111-1111-1111-111111111111" }),
  usePathname: () => "/repos/x/context",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ repos: [{ id: "11111111-1111-1111-1111-111111111111", full_name: "o/r" }] }),
  useRepoNotFound: () => false,
}));

import { ProjectContextView } from "./ProjectContextView";

const doc = (path: string, extra: Partial<ContextDoc> = {}): ContextDoc => ({
  path,
  folder: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "",
  type: "docs",
  tokens: 120,
  readable: true,
  uncommitted: false,
  used_by: { agents: 2, skills: 1 },
  ...extra,
});
const listing = (over: Partial<ContextListing> = {}): ContextListing => ({
  repo_id: REPO,
  status: "ready",
  roots: ["**/*.md"],
  roots_default: true,
  scanned_at: "2026-12-04T10:30:00Z",
  docs: [doc("docs/a.md"), doc("specs/s.md", { type: "specs", uncommitted: true })],
  ...over,
});

let current: ContextListing;
let docContent = "# Title\n\nHello <script>alert(1)</script>";
const fetchMock = vi.fn<typeof fetch>();
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  current = listing();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (url, init) => {
    const u = String(url);
    if (u.includes("/context/doc?")) return json({ path: "docs/a.md", type: "docs", content: docContent, tokens: 120, uncommitted: false });
    if (u.endsWith("/context/refresh")) {
      current = listing({ docs: [...current.docs, doc("docs/new.md")], scanned_at: "2026-12-04T11:00:00Z" });
      return json(current);
    }
    if (u.endsWith("/context/roots") && init?.method === "PUT") {
      const roots: string[] = JSON.parse(String(init.body)).roots;
      const bad = roots.findIndex((r) => r.startsWith("/"));
      if (bad >= 0) return json({ error: { code: "invalid_context_roots", message: "bad", details: { index: bad, pattern: roots[bad], reason: "absolute" } } }, 422);
      return json(listing({ roots }));
    }
    return json(current);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderView = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ context, shell }}>
        <ToastProvider>
          <ProjectContextView />
        </ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );

describe("Project Context page", () => {
  it("groups docs by folder with type and uncommitted badges, and shows the footer", async () => {
    renderView();
    expect(await screen.findByText("docs")).toBeInTheDocument();
    expect(screen.getByText("specs")).toBeInTheDocument();
    expect(screen.getByText("uncommitted")).toBeInTheDocument();
    // type badge and tokens live in the preview header, not on the row
    expect(screen.queryByText("Specs")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /s\.md/ }));
    expect(await screen.findByText("Specs")).toBeInTheDocument();
    expect(screen.getByText("120 tokens")).toBeInTheDocument();
    expect(screen.getByText(/2 documents · last scan Dec 4, 2026/)).toBeInTheDocument();
  });

  it("previews a doc: path title, tokens, 'Used by', Markdown without running raw HTML; shows the uncommitted hint", async () => {
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: /a\.md/ }));
    expect(await screen.findByRole("heading", { name: "docs/a.md" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Title" })).toBeInTheDocument();
    expect(screen.getByText("Used by 2 agents · 1 skill")).toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /s\.md/ }));
    expect(await screen.findByText(/Not visible to reviews until it is committed/)).toBeInTheDocument();
  });

  it("Refresh posts and updates the document count", async () => {
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Refresh" }));
    expect(await screen.findByText(/3 documents/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([u, i]) => String(u).endsWith("/context/refresh") && i?.method === "POST")).toBe(true);
  });

  it("empty state names the roots and offers the three actions", async () => {
    current = listing({ docs: [], roots: ["docs/**/*.md", "specs/*.md"] });
    renderView();
    expect(await screen.findByText(/docs\/\*\*\/\*\.md, specs\/\*\.md/)).toBeInTheDocument();
    for (const name of ["New document", "Upload", "Edit roots"]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
  });

  it("an invalid pattern is reported on its row and the form is kept", async () => {
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Edit roots" }));
    const input = screen.getByLabelText("Pattern 1");
    fireEvent.change(input, { target: { value: "/abs" } });
    fireEvent.click(screen.getByRole("button", { name: "Save roots" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("/abs — The pattern must be relative");
    expect(screen.getByLabelText("Pattern 1")).toHaveValue("/abs");
    fireEvent.change(screen.getByLabelText("Pattern 1"), { target: { value: "docs/**/*.md" } });
    fireEvent.click(screen.getByRole("button", { name: "Save roots" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("not-ready repo shows the text and no tree", async () => {
    current = listing({ status: "not_ready", docs: [] });
    renderView();
    expect(await screen.findByText("Repository is not ready yet")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Documents" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Refresh" })).toBeNull();
  });

  it("flags unreadable files", async () => {
    current = listing({ docs: [doc("docs/bin.md", { readable: false, tokens: null })] });
    renderView();
    expect(await screen.findAllByText("cannot be read as text")).not.toHaveLength(0);
  });
});

