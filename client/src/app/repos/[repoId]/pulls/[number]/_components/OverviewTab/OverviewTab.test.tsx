import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import brief from "../../../../../../../../messages/en/brief.json";
import blast from "../../../../../../../../messages/en/blast.json";
import common from "../../../../../../../../messages/en/common.json";
import intent from "../../../../../../../../messages/en/intent.json";
import prReview from "../../../../../../../../messages/en/prReview.json";
import type { ReviewRecord } from "@devdigest/shared";
import { OverviewTab } from "./OverviewTab";

const fetchMock = vi.fn<typeof fetch>();
const reply = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

const provenance = {
  head_sha: "abc1234def",
  trigger: "user",
  generated_at: "2026-12-05T10:00:00.000Z",
  provider: "openai",
  model: "gpt-4.1",
  facts_used: [],
  facts_missing: [],
  facts_shortened: [],
  intent_from_earlier_commit: false,
  omitted_files: 0,
  removed_items: 0,
};
const state = (over: Record<string, unknown> = {}) => ({
  pr_id: "p1",
  head_sha: "abc1234def",
  brief: {
    summary: "Adds rate limiting to the API.",
    risks: [{ kind: "security", title: "Auth surface touched", explanation: "Tokens.", severity: "high", file_refs: ["src/a.ts"] }],
    review_focus: [{ file: "src/a.ts", line: 12, reason: "Start here." }],
    provenance,
  },
  generating: null,
  auto_eligible: false,
  model_key_configured: true,
  last_failure: null,
  ...over,
});

let briefState: unknown;
beforeEach(() => {
  briefState = state();
  fetchMock.mockReset();
  fetchMock.mockImplementation((input) => {
    if (String(input).endsWith("/brief")) return reply(200, briefState);
    return reply(404, { error: { code: "not_found", message: "none" } });
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const finishedReview: ReviewRecord = {
  id: "rv1",
  pr_id: "p1",
  agent_id: "a1",
  run_id: "run1",
  agent_name: "Security",
  kind: "review",
  verdict: "request_changes",
  summary: "Stored review verdict summary.",
  score: 42,
  model: "gpt-4.1",
  created_at: "2026-12-05T09:00:00.000Z",
  findings: [],
};

function mount(onOpenFile = vi.fn(), reviews: ReviewRecord[] = []) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ brief, blast, common, intent, prReview }}>
        <OverviewTab
          prId="p1"
          prBody="Body"
          repoId="r1"
          repoFullName="o/n"
          headSha="abc1234def"
          changedPaths={["src/a.ts"]}
          onOpenFile={onOpenFile}
          reviews={reviews}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return onOpenFile;
}

describe("OverviewTab with the PR Brief", () => {
  it("AC1/AC4: PR Brief comes first, then Intent and Blast radius; Risk areas and Review focus show with a brief", async () => {
    mount();
    expect(await screen.findByText("Adds rate limiting to the API.")).toBeTruthy();
    const text = document.body.textContent ?? "";
    const at = (s: string) => text.indexOf(s);
    expect(at("PR Brief")).toBeGreaterThanOrEqual(0);
    expect(at("PR Brief")).toBeLessThan(at("Intent"));
    expect(at("PR Brief")).toBeLessThan(at("Blast radius"));
    expect(screen.getByText("Risk areas")).toBeTruthy();
    expect(screen.getByText("Review focus — read these first")).toBeTruthy();
    expect(screen.getByText("Auth surface touched")).toBeTruthy();
  });

  it("AC37: no key → no PR Brief, cards, banner or POST; Intent stays", async () => {
    briefState = state({ model_key_configured: false, auto_eligible: true });
    mount(vi.fn(), [finishedReview]);
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(0));
    expect(await screen.findByText("Body")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(document.body.textContent).toContain("Intent");
    expect(screen.queryByText("PR Brief")).toBeNull();
    expect(screen.queryByText("Stored review verdict summary.")).toBeNull();
    expect(screen.queryByText("PR SCORE")).toBeNull();
    expect(screen.queryByText("Request changes")).toBeNull();
    expect(screen.queryByRole("button", { name: /Generate|Regenerate/ })).toBeNull();
    expect(screen.queryByText("Risk areas")).toBeNull();
    expect(screen.queryByText("Review focus — read these first")).toBeNull();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
  });

  it("AC37 control: with a key the same finished review shows the verdict banner", async () => {
    mount(vi.fn(), [finishedReview]);
    expect(await screen.findByText("Adds rate limiting to the API.")).toBeTruthy();
    expect(screen.getByText("Stored review verdict summary.")).toBeTruthy();
    expect(screen.getByText("PR SCORE")).toBeTruthy();
    expect(screen.getByText("Request changes")).toBeTruthy();
  });

  it("AC41: GET pending or failing → no PR Brief", async () => {
    fetchMock.mockImplementation((input) => {
      if (String(input).endsWith("/brief")) return new Promise<Response>(() => {});
      return reply(404, { error: { code: "not_found", message: "none" } });
    });
    mount();
    expect(await screen.findByText("Body")).toBeTruthy();
    expect(screen.queryByText("PR Brief")).toBeNull();
    cleanup();
    fetchMock.mockImplementation((input) => {
      if (String(input).endsWith("/brief")) return reply(500, { error: { code: "boom", message: "x" } });
      return reply(404, { error: { code: "not_found", message: "none" } });
    });
    mount();
    expect(await screen.findByText("Body")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("PR Brief")).toBeNull();
  });

  it("AC16: a review focus click opens the file at the line", async () => {
    const open = mount();
    fireEvent.click(await screen.findByRole("button", { name: /src\/a\.ts:12 — Start here\./ }));
    expect(open).toHaveBeenCalledWith("src/a.ts", 12);
  });

  it("AC20: an old-head brief with auto_eligible fires one automatic POST", async () => {
    briefState = state({
      head_sha: "new5678abc",
      auto_eligible: true,
    });
    mount();
    await waitFor(() => {
      const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
      expect(posts).toHaveLength(1);
      expect(JSON.parse(posts[0]![1]!.body as string)).toEqual({ trigger: "auto" });
    });
  });

  it("without a brief only the PR Brief block shows (no Risk areas, no Review focus)", async () => {
    briefState = state({ brief: null });
    mount();
    expect(await screen.findByRole("button", { name: "Generate brief" })).toBeTruthy();
    expect(screen.queryByText("Risk areas")).toBeNull();
    expect(screen.queryByText("Review focus — read these first")).toBeNull();
  });
});
