import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ContextDoc, ContextListing, SkillContext } from "@devdigest/shared";
import skills from "../../../../../../../messages/en/skills.json";
import context from "../../../../../../../messages/en/context.json";

const REPO = "11111111-1111-1111-1111-111111111111";
vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => ({ repoId: "11111111-1111-1111-1111-111111111111" }) }));

import { ContextTab } from "./ContextTab";

const doc = (path: string): ContextDoc => ({
  path,
  folder: "docs",
  type: "docs",
  tokens: 10,
  readable: true,
  uncommitted: false,
  used_by: { agents: 0, skills: 0 },
});
let status: "ready" | "not_ready";
let attached: SkillContext["attached"];
const fetchMock = vi.fn<typeof fetch>();
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });

beforeEach(() => {
  status = "ready";
  attached = [{ path: "docs/a.md", state: "ok" }];
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (url, init) => {
    if (init?.method === "PUT") {
      const paths: string[] = JSON.parse(String(init.body)).paths;
      return json({ repo_id: REPO, attached: paths.map((path) => ({ path, state: "ok" })) });
    }
    if (String(url).includes("/skills/k1/context")) return json({ repo_id: REPO, attached });
    const body: ContextListing = {
      repo_id: REPO,
      status,
      roots: ["**/*.md"],
      roots_default: true,
      scanned_at: null,
      docs: status === "ready" ? [doc("docs/a.md"), doc("docs/b.md")] : [],
    };
    return json(body);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderTab = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NextIntlClientProvider locale="en" messages={{ skills, context }}>
        <ContextTab skillId="k1" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );

describe("Skill panel — Context tab", () => {
  it("shows hint and counter; ticking PUTs repo_id + paths and the Serializes as preview follows the order", async () => {
    renderTab();
    expect(await screen.findByText("Any agent using this skill inherits these documents.")).toBeInTheDocument();
    expect(screen.getByText("1 attached")).toBeInTheDocument();
    expect(screen.getByTestId("skill-context-serialized")).toHaveTextContent("## Project specifications - docs/a.md");

    fireEvent.click(screen.getByRole("checkbox", { name: "docs/b.md" }));
    await waitFor(() => {
      const put = fetchMock.mock.calls.find(([, i]) => i?.method === "PUT");
      expect(String(put![0])).toContain("/skills/k1/context");
      expect(JSON.parse(String(put![1]!.body))).toEqual({ repo_id: REPO, paths: ["docs/a.md", "docs/b.md"] });
    });
    await waitFor(() => expect(screen.getByText("2 attached")).toBeInTheDocument());

    fireEvent.keyDown(screen.getByRole("button", { name: "Drag to reorder docs/b.md" }), { key: "ArrowUp", altKey: true });
    await waitFor(() =>
      expect(screen.getByTestId("skill-context-serialized").textContent).toBe(
        "## Project specifications\n- docs/b.md\n- docs/a.md",
      ),
    );
  });

  it("shows the not-ready text and no list", async () => {
    status = "not_ready";
    renderTab();
    expect(await screen.findByText("Repository is not ready yet")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
