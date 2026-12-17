import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AgentContext, ContextDoc, ContextListing } from "@devdigest/shared";
import agents from "../../../../../../../../messages/en/agents.json";
import context from "../../../../../../../../messages/en/context.json";
import { TABS } from "../../constants";

vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => ({ repoId: REPO }) }));
const REPO = "11111111-1111-1111-1111-111111111111";

import { ContextTab } from "./ContextTab";

const doc = (path: string, tokens: number): ContextDoc => ({
  path,
  folder: "docs",
  type: "docs",
  tokens,
  readable: true,
  uncommitted: false,
  used_by: { agents: 0, skills: 0 },
});
const listing = (docs: ContextDoc[], status: "ready" | "not_ready" = "ready"): ContextListing => ({
  repo_id: REPO,
  status,
  roots: ["**/*.md"],
  roots_default: true,
  scanned_at: null,
  docs,
});

let agentCtx: AgentContext;
let listingBody: ContextListing;
const fetchMock = vi.fn<typeof fetch>();
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  agentCtx = { repo_id: REPO, attached: [{ path: "docs/a.md", state: "ok" }], inherited: [] };
  listingBody = listing([doc("docs/a.md", 100), doc("docs/b.md", 50)]);
  fetchMock.mockImplementation(async (url, init) => {
    const u = String(url);
    if (init?.method === "PUT") return json({ ...agentCtx, attached: JSON.parse(String(init.body)).paths.map((path: string) => ({ path, state: "ok" })) });
    if (u.includes("/agents/a1/context")) return json(agentCtx);
    if (u.includes("/context")) return json(listingBody);
    return json({});
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderTab = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NextIntlClientProvider locale="en" messages={{ agents, context }}>
        <ContextTab agentId="a1" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );

describe("Agent editor — Context tab", () => {
  it("is the tab after Skills", () => {
    expect(TABS.map((t) => t.key)).toEqual(["config", "skills", "context", "evals", "ci"]);
  });

  it("shows the hint, counter and total, and ticking a row PUTs the ordered paths for the active repo", async () => {
    renderTab();
    expect(await screen.findByText("1 of 2 attached")).toBeInTheDocument();
    expect(screen.getByText(/Injected as an untrusted block \(## Project context\)/)).toBeInTheDocument();
    expect(screen.getByText(/Order matters — earlier docs appear earlier/)).toBeInTheDocument();
    expect(screen.getByText("≈ 100 tokens")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "docs/b.md" }));
    await waitFor(() => {
      const put = fetchMock.mock.calls.find(([, i]) => i?.method === "PUT");
      expect(put).toBeDefined();
      expect(JSON.parse(String(put![1]!.body))).toEqual({ repo_id: REPO, paths: ["docs/a.md", "docs/b.md"] });
    });
  });

  it("shows inherited rows checked and read-only with the skill name, counted once", async () => {
    agentCtx.inherited = [{ path: "docs/b.md", state: "ok", skill_id: "k", skill_name: "Security rules" }];
    renderTab();
    expect(await screen.findByText("via Security rules")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "docs/b.md" })).toBeChecked();
    expect(screen.getByText("2 of 2 attached")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "docs/b.md" }));
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === "PUT")).toBe(false);
  });

  it("warns above 20 000 tokens without disabling anything", async () => {
    listingBody = listing([doc("docs/a.md", 20_001)]);
    renderTab();
    expect(await screen.findByText("Large context — every run sends these tokens")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "docs/a.md" })).toBeEnabled();
  });

  it("shows the not-ready text and no list when the clone is not ready", async () => {
    listingBody = listing([], "not_ready");
    renderTab();
    expect(await screen.findByText("Repository is not ready yet")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("flags an attached path outside the context roots", async () => {
    agentCtx.attached = [{ path: "other/x.md", state: "outside_roots" }];
    renderTab();
    expect(await screen.findByText(/outside context roots/)).toBeInTheDocument();
  });
});
