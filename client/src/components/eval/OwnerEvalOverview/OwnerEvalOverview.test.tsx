import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { EvalOwnerDashboard } from "@devdigest/shared";
import { makeRun, renderIntl } from "../test-utils";
import { OwnerEvalOverview } from "./OwnerEvalOverview";
import { promotedFrom } from "./labels";

const hooks = vi.hoisted(() => ({
  dashboard: vi.fn(),
  start: vi.fn(),
  compare: vi.fn(),
  preview: vi.fn(),
  promote: vi.fn(),
}));
vi.mock("@/lib/hooks/eval", () => ({
  useOwnerEvalDashboard: hooks.dashboard,
  useStartOwnerRun: hooks.start,
  useEvalCompare: hooks.compare,
  useEvalPromotePreview: hooks.preview,
  usePromoteRun: hooks.promote,
  activeRunIdOf: () => null,
}));

const older = makeRun({ id: "r1", started_at: "2026-05-19T09:14:00.000Z", config_version: 6 });
const latest = makeRun({ id: "r2", config_version: 7 });

const dashboard = (over: Partial<EvalOwnerDashboard> = {}): EvalOwnerDashboard => ({
  owner: { kind: "agent", id: "agent-1", name: "Security", model: "gpt-4.1" },
  current_config: { version: 8, fingerprint: "fp-8", note: "Promoted from v6" },
  confirmed_cases: 12,
  latest,
  deltas: { recall: 0.05, precision: 0, grounding_pass_rate: null },
  sparkline: [],
  trend: [],
  regression: null,
  runs: [latest, older],
  ...over,
});

const startMutation = (over: Record<string, unknown> = {}) => ({
  mutate: vi.fn(),
  reset: vi.fn(),
  isPending: false,
  error: null,
  ...over,
});

beforeEach(() => {
  Object.values(hooks).forEach((h) => h.mockReset());
  hooks.dashboard.mockReturnValue({ data: dashboard(), isError: false, refetch: vi.fn() });
  hooks.start.mockReturnValue(startMutation());
  hooks.compare.mockReturnValue({ data: undefined, isError: false, refetch: vi.fn() });
  hooks.preview.mockReturnValue({ data: undefined, isError: false, refetch: vi.fn() });
  hooks.promote.mockReturnValue({ mutate: vi.fn(), isPending: false, data: undefined, error: null });
});
afterEach(cleanup);

const mount = () => renderIntl(<OwnerEvalOverview ownerKind="agent" ownerId="agent-1" header={<h1>Security</h1>} />);

// The header button comes first; an empty trend chart renders a second "Run eval" action.
const runEval = () => screen.getAllByRole("button", { name: "Run eval" })[0]!;

describe("OwnerEvalOverview", () => {
  it("labels the current version as promoted from the earlier one (AC-73)", () => {
    mount();
    expect(screen.getByText("Current config: v8 · promoted from v6")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Security" })).toBeInTheDocument();
    // metric cards and runs table are composed in
    expect(screen.getByRole("region", { name: "Recall" })).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("hides Run eval on request and renders the slot under the metric cards and the end-of-row content (screen 05)", () => {
    renderIntl(
      <OwnerEvalOverview
        ownerKind="agent"
        ownerId="agent-1"
        runButton={false}
        topEnd={<a href="/eval/agents/agent-1">Dashboard link</a>}
        afterMetrics={<section aria-label="Cases slot" />}
      />,
    );
    // only the empty trend chart's own action is left
    expect(screen.queryAllByRole("button", { name: "Run eval" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Dashboard link" })).toBeInTheDocument();
    const slot = screen.getByRole("region", { name: "Cases slot" });
    const cards = screen.getByRole("region", { name: "Cases passed" });
    expect(cards.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(slot.compareDocumentPosition(screen.getByRole("table")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps the slot rendered while the dashboard loads", () => {
    hooks.dashboard.mockReturnValue({ data: undefined, isError: false, refetch: vi.fn() });
    renderIntl(<OwnerEvalOverview ownerKind="agent" ownerId="agent-1" afterMetrics={<section aria-label="Cases slot" />} />);
    expect(screen.getByRole("region", { name: "Cases slot" })).toBeInTheDocument();
  });

  it("asks for confirmation with the number of confirmed cases before starting a run (cost guard)", () => {
    const start = startMutation();
    hooks.start.mockReturnValue(start);
    mount();
    fireEvent.click(runEval());
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Runs 12 confirmed cases against gpt-4.1");
    expect(start.mutate).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Start run" }));
    expect(start.mutate).toHaveBeenCalledWith({ kind: "agent", id: "agent-1" }, expect.any(Object));
  });

  it("cannot start a run without confirmed cases, and Escape cancels the dialog", () => {
    hooks.dashboard.mockReturnValue({ data: dashboard({ confirmed_cases: 0 }), isError: false, refetch: vi.fn() });
    mount();
    fireEvent.click(runEval());
    expect(screen.getByRole("dialog")).toHaveTextContent("There are no confirmed cases to run.");
    expect(screen.getByRole("button", { name: "Start run" })).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("re-queries the dashboard with the chosen window (AC-63)", () => {
    mount();
    expect(hooks.dashboard).toHaveBeenLastCalledWith("agent", "agent-1", 30);
    fireEvent.click(screen.getByRole("button", { name: "7 days" }));
    expect(hooks.dashboard).toHaveBeenLastCalledWith("agent", "agent-1", 7);
  });

  it("opens the compare modal from the regression banner (AC-60)", () => {
    hooks.dashboard.mockReturnValue({
      data: dashboard({
        regression: {
          base_run_id: "r1",
          head_run_id: "r2",
          newly_failing_cases: 1,
          regressed: [{ metric: "precision", delta_points: -3 }],
          improved: [],
        },
      }),
      isError: false,
      refetch: vi.fn(),
    });
    mount();
    expect(screen.getByRole("alert")).toHaveTextContent("on v7 (previous v6)");
    fireEvent.click(screen.getAllByRole("button", { name: "Compare" })[0]!);
    expect(hooks.compare).toHaveBeenLastCalledWith("r1", "r2");
    expect(screen.getByRole("dialog")).toHaveTextContent("Compare runs");
  });

  it("disables Run eval and shows progress while a run is active", () => {
    const running = makeRun({ id: "r3", status: "running", progress: { done: 3, total: 12 }, metrics: null });
    hooks.dashboard.mockReturnValue({ data: dashboard({ runs: [running, latest] }), isError: false, refetch: vi.fn() });
    mount();
    expect(runEval()).toBeDisabled();
    expect(screen.getAllByText("Run in progress (3/12)").length).toBeGreaterThan(0);
  });
});

describe("promotedFrom", () => {
  it("extracts the source version from a promote note only", () => {
    expect(promotedFrom("Promoted from v3")).toBe("v3");
    expect(promotedFrom("Restored from v3")).toBeNull();
    expect(promotedFrom(null)).toBeNull();
  });
});
