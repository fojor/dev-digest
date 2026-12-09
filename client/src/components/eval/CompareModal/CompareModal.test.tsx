import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import type { EvalRun, EvalRunComparison } from "@devdigest/shared";
import { makeRun, renderIntl } from "../test-utils";
import { CompareModal } from "./CompareModal";

const compareHook = vi.hoisted(() => vi.fn());
vi.mock("@/lib/hooks/eval", () => ({ useEvalCompare: compareHook }));

const agentConfig = (over: Record<string, unknown>) =>
  ({ ...(makeRun().config as object), ...over }) as EvalRun["config"];

const base = makeRun({
  id: "base",
  config_version: 6,
  started_at: "2026-05-19T10:08:00.000Z",
  config: agentConfig({ fingerprint: "fp-6", system_prompt: "Be strict.\nCheck auth." }),
  metrics: { ...makeRun().metrics!, recall: 0.7, precision: 0.9, grounding_pass_rate: null },
});
const head = makeRun({
  id: "head",
  config_version: 7,
  config: agentConfig({ fingerprint: "fp-7", model: "gpt-5", system_prompt: "Be strict.\nCheck auth and SQL." }),
});

const comparison = (over: Partial<EvalRunComparison> = {}): EvalRunComparison => ({
  base,
  head,
  same_dataset: true,
  dataset_diff: { added: 0, removed: 0, changed: 0 },
  metric_deltas: { recall: 0.12, precision: 0, grounding_pass_rate: null },
  config_diff: {
    system_prompt_changed: true,
    model_changed: true,
    provider_changed: false,
    strategy_changed: false,
    skills_added: ["Security"],
    skills_removed: [],
    skills_version_changed: [],
  },
  case_changes: [
    { case_id: "c1", case_name: "SQL injection", base_status: "failed", head_status: "passed" },
    { case_id: "c2", case_name: "Same", base_status: "passed", head_status: "passed" },
  ],
  ...over,
});

const open = (cmp: EvalRunComparison | undefined, onClose = vi.fn(), onPromote = vi.fn(), current = "fp-7") => {
  compareHook.mockReturnValue({ data: cmp, isError: false, refetch: vi.fn() });
  renderIntl(
    <CompareModal baseRunId="base" headRunId="head" currentFingerprint={current} onPromote={onPromote} onClose={onClose} />,
  );
  return { onClose, onPromote };
};

beforeEach(() => compareHook.mockReset());
afterEach(cleanup);

describe("CompareModal", () => {
  it("shows deltas older → newer, config changes, case changes, and Promote vs Current config (AC-37, AC-40, AC-69)", () => {
    const { onPromote } = open(comparison());
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("v6 → v7");
    expect(dialog).toHaveTextContent("Recall70%82%+12");
    expect(dialog).toHaveTextContent("Citation accuracy—95%—");
    expect(dialog).toHaveTextContent("Model: gpt-4.1 → gpt-5");
    expect(dialog).toHaveTextContent("Skills added: Security");
    expect(dialog).toHaveTextContent("- Check auth.");
    expect(dialog).toHaveTextContent("+ Check auth and SQL.");
    expect(dialog).toHaveTextContent("SQL injection: failed → passed");
    expect(dialog).not.toHaveTextContent("Same: passed");
    expect(screen.queryByText(/not directly comparable/)).not.toBeInTheDocument();

    // head matches the current config; base is promotable
    expect(screen.getByText("Current config")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Promote v6" }));
    expect(onPromote).toHaveBeenCalledWith(base);
  });

  it("warns about different case sets with counts and omits case changes (AC-38)", () => {
    open(comparison({ same_dataset: false, dataset_diff: { added: 2, removed: 1, changed: 3 }, case_changes: null }));
    expect(screen.getByRole("alert")).toHaveTextContent("Different case sets — metrics are not directly comparable");
    expect(screen.getByRole("alert")).toHaveTextContent("2 added · 1 removed · 3 changed");
    expect(screen.queryByText("Case status changes")).not.toBeInTheDocument();
  });

  it("says so when no case changed status", () => {
    open(comparison({ case_changes: [] }));
    expect(screen.getByText("No case changed status")).toBeInTheDocument();
  });

  it("closes on Escape and on the Close button", () => {
    const { onClose } = open(comparison());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    // Header X and the footer button are both named "Close".
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]!);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("shows a loading state while the comparison is fetched", () => {
    open(undefined);
    expect(screen.getByRole("status", { name: "Loading comparison…" })).toBeInTheDocument();
  });
});
