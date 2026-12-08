import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import brief from "../../../../../../../../../../messages/en/brief.json";
import prReview from "../../../../../../../../../../messages/en/prReview.json";
import type { PrBrief } from "@devdigest/shared";
import type { BriefView } from "../../types";
import { PrBriefSummary } from "./PrBriefSummary";

afterEach(cleanup);

const storedBrief = (summary = "Adds rate limiting."): PrBrief => ({
  summary,
  risks: [],
  review_focus: [],
  provenance: {
    head_sha: "abc1234def",
    trigger: "user",
    generated_at: "2026-12-05T10:00:00.000Z",
    provider: "openai",
    model: "gpt-4.1",
    facts_used: ["pr_title"],
    facts_missing: ["intent", "blast_radius", "linked_issue"],
    facts_shortened: [],
    intent_from_earlier_commit: false,
    omitted_files: 0,
    removed_items: 3,
  },
});

const view = (over: Partial<BriefView> = {}): BriefView => ({
  status: "ready",
  visible: true,
  brief: storedBrief(),
  headSha: "abc1234def",
  outdated: false,
  failureKey: null,
  busy: false,
  trigger: null,
  generate: vi.fn(),
  ...over,
});

const verdict = {
  verdict: "request_changes" as const,
  summary: "Hardcoded secret.",
  score: 42,
  findingsCount: 1,
  blockers: 1,
  agentName: "Security",
};

const mount = (v: BriefView, vd: Parameters<typeof PrBriefSummary>[0]["verdict"] = null) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ brief, prReview }}>
      <PrBriefSummary view={v} verdict={vd} />
    </NextIntlClientProvider>,
  );

describe("PrBriefSummary", () => {
  it("AC40/E35: no brief and a failure shows Generate, the hint, the message and Retry; Retry generates", () => {
    const v = view({ status: "empty", brief: null, failureKey: "provider_error" });
    mount(v);
    expect(screen.getByRole("button", { name: "Generate brief" })).toBeTruthy();
    expect(
      screen.getByText("Generate a brief to see what this PR does, its risk areas and where to start reviewing."),
    ).toBeTruthy();
    expect(screen.getByText("Couldn't generate the brief: the model provider returned an error")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(v.generate).toHaveBeenCalledTimes(1);
  });

  it("AC2: empty shows the Generate button and the hint, and the click generates", () => {
    const v = view({ status: "empty", brief: null });
    mount(v);
    expect(
      screen.getByText("Generate a brief to see what this PR does, its risk areas and where to start reviewing."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Generate brief" }));
    expect(v.generate).toHaveBeenCalledTimes(1);
  });

  it("AC21/AC28: first generation shows a skeleton and a disabled Generating… button", () => {
    mount(view({ status: "first_generating", brief: null, busy: true, trigger: "user" }));
    const button = screen.getByRole("button", { name: "Generating…" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByRole("status", { name: "Generating the brief" })).toBeTruthy();
  });

  it("AC19/AC32: while auto-regenerating the old summary stays and the status names the new commit", () => {
    mount(view({ status: "auto_regenerating", busy: true, trigger: "auto", headSha: "fedcba9876" }));
    expect(screen.getByText("Adds rate limiting.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Regenerating for new commit fedcba9…");
  });

  it("AC22: shows the failure reason with Retry; Retry generates and the old brief stays", () => {
    const v = view({ failureKey: "timeout" });
    mount(v);
    expect(screen.getByRole("status").textContent).toContain("Couldn't generate the brief: the request took too long");
    expect(screen.getByText("Adds rate limiting.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(v.generate).toHaveBeenCalledTimes(1);
  });

  it("AC34: marks an outdated brief with its commit", () => {
    mount(view({ outdated: true }));
    const marker = screen.getByText("Outdated — generated for abc1234 · the PR has new commits");
    const regenerate = screen.getByRole("button", { name: /Regenerate/ });
    expect(marker.parentElement).toBe(regenerate.parentElement);
  });

  it("AC24/E19: the verdict banner shows only with a verdict", () => {
    const { unmount } = mount(view(), verdict);
    expect(screen.getByText("Request changes")).toBeTruthy();
    unmount();
    mount(view(), null);
    expect(screen.queryByText("Request changes")).toBeNull();
  });

  it("AC24: the verdict banner shows in the empty state (no brief yet) when a review finished", () => {
    mount(view({ status: "empty", brief: null }), verdict);
    expect(screen.getByText("Request changes")).toBeTruthy();
  });

  it("AC9/AC23: Generated without names Intent and Blast radius; Based on shows model, commit and removed count", () => {
    mount(view());
    expect(screen.getByText("Generated without: Intent, Blast radius")).toBeTruthy();
    const based = screen.getByText(/^Based on:/);
    expect(based.textContent).toContain("model gpt-4.1");
    expect(based.textContent).toContain("commit abc1234");
    expect(based.textContent).toContain("missing: Intent, Blast radius, Linked issue");
    expect(based.textContent).toContain("3 items removed or not matching the diff");
  });

  it("NFR4: model text renders as plain text", () => {
    const evil = '<img src=x onerror="alert(1)">';
    mount(view({ brief: storedBrief(evil) }));
    expect(screen.getByText(evil)).toBeTruthy();
    expect(document.querySelector("img")).toBeNull();
  });
});
