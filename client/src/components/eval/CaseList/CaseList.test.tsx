import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { EvalCase } from "@devdigest/shared";
import evalCases from "../../../../messages/en/evalCases.json";
import type * as EvalHooks from "@/lib/hooks/eval";
import { buildCaseListLabels } from "../case-labels";
import { CaseList } from "./CaseList";

const mocks = vi.hoisted(() => ({ startRun: vi.fn(), del: vi.fn() }));

vi.mock("@/lib/hooks/eval", async (importOriginal) => {
  const actual = await importOriginal<typeof EvalHooks>();
  return {
    ...actual,
    useStartCaseRun: () => ({ mutateAsync: mocks.startRun, isPending: false }),
    useDeleteEvalCase: () => ({ mutateAsync: mocks.del, isPending: false }),
  };
});

const t = createTranslator({ locale: "en", messages: { evalCases }, namespace: "evalCases" });
const labels = buildCaseListLabels(t as never);

const base = {
  owner_kind: "agent" as const,
  owner_id: "ag1",
  input: { diff: "", files: [], meta: { repo: "r", pr_number: 1, title: "t", base: "main", head_sha: "h" } },
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};
const result = (status: "passed" | "failed", got: number) => ({
  run_id: "r",
  status,
  expected_count: 1,
  got_count: got,
  duration_ms: 1,
  cost_usd: 0,
  cost_partial: false,
});
const mustFind = { kind: "must_find" as const, file: "a.ts", start_line: 1, end_line: 1, severity: "CRITICAL", category: "security" };
const cases: EvalCase[] = [
  { ...base, id: "c1", name: "stripe-key-leak", status: "confirmed", expectations: [mustFind], last_result: result("passed", 1) },
  { ...base, id: "c2", name: "missing-retry", status: "confirmed", expectations: [mustFind], last_result: result("failed", 0) },
  {
    ...base,
    id: "c3",
    name: "clean-refactor",
    status: "confirmed",
    expectations: [{ ...mustFind, kind: "must_not_flag" }],
    last_result: null,
  },
  { ...base, id: "c4", name: "draft-one", status: "draft", expectations: [mustFind], last_result: null },
];

beforeEach(() => {
  mocks.startRun.mockReset().mockResolvedValue({ id: "run" });
  mocks.del.mockReset().mockResolvedValue(undefined);
});

describe("CaseList", () => {
  it("renders name, status, expected/got and the severity · category chip per row (AC-9)", () => {
    render(<CaseList cases={cases} labels={labels} onOpen={vi.fn()} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent("stripe-key-leak");
    expect(rows[0]).toHaveTextContent("Passed · expected 1 finding, got 1");
    expect(rows[0]).toHaveTextContent("CRITICAL · security");
    expect(rows[1]).toHaveTextContent("Failed · expected 1 finding, got 0");
    expect(rows[2]).toHaveTextContent("Never run");
    expect(rows[2]).toHaveTextContent(labels.noMustFind);
    expect(rows[3]).toHaveTextContent("Draft");
  });

  it("asks for confirmation before deleting a case (AC-14)", async () => {
    render(<CaseList cases={cases} labels={labels} onOpen={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: `${labels.delete}: stripe-key-leak` }));
    expect(mocks.del).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toHaveTextContent(labels.deleteBody("stripe-key-leak"));
    fireEvent.click(screen.getByRole("button", { name: labels.deleteConfirm }));
    await waitFor(() => expect(mocks.del).toHaveBeenCalledWith("c1"));
  });

  it("does not delete when the confirmation is cancelled", () => {
    render(<CaseList cases={cases} labels={labels} onOpen={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: `${labels.delete}: stripe-key-leak` }));
    fireEvent.click(screen.getByRole("button", { name: labels.cancel }));
    expect(mocks.del).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("starts a single-case run from the row (AC-50) and opens the modal", () => {
    const onOpen = vi.fn();
    render(<CaseList cases={cases} labels={labels} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("button", { name: `${labels.run}: missing-retry` }));
    expect(mocks.startRun).toHaveBeenCalledWith("c2");
    fireEvent.click(screen.getByRole("button", { name: `${labels.open}: missing-retry` }));
    expect(onOpen).toHaveBeenCalledWith(cases[1]);
  });

  it("renders the empty state", () => {
    render(<CaseList cases={[]} labels={labels} onOpen={vi.fn()} />);
    expect(screen.getByText(labels.empty)).toBeInTheDocument();
  });
});
