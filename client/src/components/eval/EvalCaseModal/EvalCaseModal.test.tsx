import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { EvalCase, EvalCaseDraft } from "@devdigest/shared";
import evalCases from "../../../../messages/en/evalCases.json";
import { ApiError } from "@/lib/api";
import type * as EvalHooks from "@/lib/hooks/eval";
import { buildEvalCaseModalLabels } from "../case-labels";
import { RUN_ON_SAVE_KEY } from "./constants";
import { EvalCaseModal } from "./EvalCaseModal";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  confirm: vi.fn(),
  startRun: vi.fn(),
}));

vi.mock("@/lib/hooks/eval", async (importOriginal) => {
  const actual = await importOriginal<typeof EvalHooks>();
  const mutation = (fn: (...a: never[]) => unknown) => () => ({ mutateAsync: fn, isPending: false });
  return {
    ...actual,
    useCreateEvalCase: mutation(mocks.create),
    useUpdateEvalCase: mutation(mocks.update),
    useConfirmEvalCase: mutation(mocks.confirm),
    useStartCaseRun: mutation(mocks.startRun),
    useEvalRun: () => ({
      data: { run: { status: "running", progress: { done: 0, total: 1 } }, results: [] },
    }),
  };
});

const t = createTranslator({ locale: "en", messages: { evalCases }, namespace: "evalCases" });
const labels = buildEvalCaseModalLabels(t as never);

const DIFF = ["--- a/src/config.ts", "+++ b/src/config.ts", "@@ -10,3 +10,4 @@", " a", " b", '+c', " d"].join("\n");
const EXPECTATIONS = [
  { kind: "must_find" as const, file: "src/config.ts", start_line: 12, end_line: 12, severity: "CRITICAL", category: "security" },
];
const input = {
  diff: DIFF,
  files: ["src/config.ts"],
  meta: { repo: "acme/api", pr_number: 4, title: "Add key", base: "main", head_sha: "abc123" },
};

const draft = (over: Partial<EvalCaseDraft> = {}): EvalCaseDraft => ({
  owner_kind: "agent",
  owner_id: "ag1",
  name: "stripe-key-leak",
  status: "confirmed",
  input,
  expectations: EXPECTATIONS,
  source_finding_id: "f1",
  warnings: [],
  owner_options: [{ kind: "agent", id: "ag1", name: "Security" }],
  ...over,
});

const savedCase = (over: Partial<EvalCase> = {}): EvalCase => ({
  id: "case1",
  owner_kind: "agent",
  owner_id: "ag1",
  name: "stripe-key-leak",
  status: "confirmed",
  input,
  expectations: EXPECTATIONS,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  last_result: {
    run_id: "r1",
    status: "passed",
    expected_count: 1,
    got_count: 1,
    duration_ms: 1800,
    cost_usd: 0.02,
    cost_partial: false,
  },
  ...over,
});

const renderDraft = (d = draft(), onClose = vi.fn()) =>
  render(<EvalCaseModal mode="create-from-draft" draft={d} labels={labels} onClose={onClose} />);
const renderEdit = (c = savedCase(), onClose = vi.fn()) =>
  render(<EvalCaseModal mode="edit" evalCase={c} labels={labels} onClose={onClose} />);

const editor = () => screen.getByRole("textbox", { name: labels.expected });

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  window.localStorage.clear();
  mocks.create.mockResolvedValue(savedCase({ last_result: null }));
  mocks.update.mockResolvedValue(savedCase());
  mocks.startRun.mockResolvedValue({ id: "run-1" });
});

describe("EvalCaseModal", () => {
  it("opens from a draft and cancelling makes no create call (AC-3)", () => {
    const onClose = vi.fn();
    renderDraft(draft(), onClose);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: labels.cancel }));
    expect(onClose).toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("shows the Diff / Files / PR meta tabs and an editable JSON editor with its last result (AC-10)", () => {
    renderEdit();
    expect(screen.getByTestId("input-diff")).toHaveTextContent("+c");
    // +/- lines are highlighted per kind (screen 06)
    const diff = screen.getByTestId("input-diff");
    expect(diff.querySelector('[data-kind="add"]')).toHaveTextContent("+c");
    expect(diff.querySelector('[data-kind="hunk"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: labels.tabs.files }));
    expect(screen.getByText("src/config.ts")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: labels.tabs.meta }));
    expect(screen.getByText("acme/api")).toBeInTheDocument();
    expect(screen.getByText(labels.validJson)).toBeInTheDocument();
    fireEvent.change(editor(), { target: { value: "[" } });
    expect(editor()).toHaveValue("[");
    expect(screen.getByText(labels.invalidJson)).toBeInTheDocument();
  });

  it("keeps the input tabs read-only (AC-13)", () => {
    renderEdit();
    // only the name field and the expectations editor are editable
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: labels.tabs.meta }));
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
  });

  it("shows the last run area with status, expected/got, duration and cost (AC-53)", () => {
    renderEdit();
    const area = screen.getByTestId("last-run");
    expect(area).toHaveTextContent("Last run passed");
    expect(area).toHaveAttribute("data-status", "passed");
    expect(area).toHaveTextContent("expected 1 finding, got 1");
    expect(area).toHaveTextContent("1.8s");
    expect(area).toHaveTextContent("$0.020");
  });

  it.each([
    ["invalid JSON", "[", "The text is not valid JSON"],
    ["file not in the diff", JSON.stringify([{ ...EXPECTATIONS[0], file: "x.ts" }]), "x.ts is not in the diff"],
    ["range outside every hunk", JSON.stringify([{ ...EXPECTATIONS[0], start_line: 90, end_line: 91 }]), "outside every changed hunk"],
    ["start after end", JSON.stringify([{ ...EXPECTATIONS[0], start_line: 12, end_line: 11 }]), "start_line must be less than"],
  ])("blocks Save and shows the error for %s (AC-11)", (_name, value, message) => {
    renderEdit();
    fireEvent.change(editor(), { target: { value } });
    expect(screen.getByRole("button", { name: labels.save })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(message);
  });

  it("blocks Save on a contradictory must_find / must_not_flag overlap (AC-12)", () => {
    renderEdit();
    fireEvent.change(editor(), {
      target: { value: JSON.stringify([EXPECTATIONS[0], { ...EXPECTATIONS[0], kind: "must_not_flag" }]) },
    });
    expect(screen.getByRole("button", { name: labels.save })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("overlaps a must_not_flag");
  });

  it("disables Save with a message when the draft diff could not be captured", () => {
    renderDraft(draft({ warnings: ["diff_unavailable"] }));
    expect(screen.getByText(labels.blocked)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: labels.save })).toBeDisabled();
  });

  it("disables Run case with a tooltip while the form has unsaved edits (AC-51)", () => {
    renderEdit();
    const run = screen.getByRole("button", { name: labels.runCase });
    expect(run).toBeEnabled();
    fireEvent.change(screen.getByRole("textbox", { name: labels.name }), { target: { value: "renamed" } });
    expect(run).toBeDisabled();
    expect(screen.getByTitle(labels.saveFirst)).toBeInTheDocument();
  });

  it("starts a single-case run after saving when Run on save is on, and shows its progress (AC-56)", async () => {
    renderDraft();
    fireEvent.click(screen.getByRole("switch", { name: labels.runOnSave }));
    fireEvent.click(screen.getByRole("button", { name: labels.save }));
    await waitFor(() => expect(mocks.startRun).toHaveBeenCalledWith("case1"));
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("status")).toHaveTextContent("Run running · 0/1 cases");
  });

  it("starts no run when validation fails or the server rejects the save (AC-57)", async () => {
    renderDraft();
    fireEvent.click(screen.getByRole("switch", { name: labels.runOnSave }));
    fireEvent.change(editor(), { target: { value: "[" } });
    fireEvent.click(screen.getByRole("button", { name: labels.save }));
    expect(mocks.create).not.toHaveBeenCalled();

    fireEvent.change(editor(), { target: { value: JSON.stringify(EXPECTATIONS) } });
    mocks.create.mockRejectedValueOnce(new ApiError("Overlapping expectations", 422, "eval_contradictory_expectations"));
    fireEvent.click(screen.getByRole("button", { name: labels.save }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Overlapping expectations");
    expect(mocks.startRun).not.toHaveBeenCalled();
  });

  it("keeps the save and shows a message on a 409 active run (AC-58)", async () => {
    mocks.startRun.mockRejectedValue(new ApiError("active", 409, "eval_run_active", { active_run_id: "run-9" }));
    renderDraft();
    fireEvent.click(screen.getByRole("switch", { name: labels.runOnSave }));
    fireEvent.click(screen.getByRole("button", { name: labels.save }));
    const notice = await screen.findByText(labels.runActive);
    expect(notice).toBeInTheDocument();
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("defaults Run on save to off, remembers the choice and leaves the status unchanged (AC-59)", async () => {
    const first = renderEdit();
    const toggle = screen.getByRole("switch", { name: labels.runOnSave });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    expect(window.localStorage.getItem(RUN_ON_SAVE_KEY)).toBe("1");
    first.unmount();

    renderEdit(savedCase({ status: "confirmed" }));
    expect(screen.getByRole("switch", { name: labels.runOnSave })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("button", { name: labels.save }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalled());
    const patch = (mocks.update.mock.calls[0]![0] as { patch: Record<string, unknown> }).patch;
    expect(patch).not.toHaveProperty("status");
  });

  it("offers an owner choice when the draft has a skill option (AC-76)", async () => {
    renderDraft(
      draft({
        owner_options: [
          { kind: "agent", id: "ag1", name: "Security" },
          { kind: "skill", id: "sk1", name: "Secrets" },
        ],
      }),
    );
    const group = screen.getByRole("group", { name: labels.owner });
    fireEvent.click(within(group).getByRole("radio", { name: /Secrets/ }));
    fireEvent.click(screen.getByRole("button", { name: labels.save }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ owner_kind: "skill", owner_id: "sk1" });
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    renderEdit(savedCase(), onClose);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("moves focus into the dialog on open and keeps Tab inside it", () => {
    render(
      <>
        <button>behind</button>
        <EvalCaseModal mode="edit" evalCase={savedCase()} labels={labels} onClose={vi.fn()} />
      </>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: "behind" }));

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled])'),
    );
    const last = focusables[focusables.length - 1]!;
    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(focusables[0]);
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it("prefixes the subtitle with the owner name from the draft", () => {
    renderDraft();
    expect(screen.getByText(`Security · ${labels.subtitle}`)).toBeInTheDocument();
  });
});
