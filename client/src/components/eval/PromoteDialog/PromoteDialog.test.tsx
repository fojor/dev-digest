import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import type { EvalPromotePreview, EvalRun, EvalRunConfig } from "@devdigest/shared";
import { makeRun, renderIntl } from "../test-utils";
import { PromoteDialog } from "./PromoteDialog";

const hooks = vi.hoisted(() => ({ preview: vi.fn(), promote: vi.fn() }));
vi.mock("@/lib/hooks/eval", () => ({
  useEvalPromotePreview: hooks.preview,
  usePromoteRun: hooks.promote,
}));

const config = (over: Record<string, unknown>) => ({ ...(makeRun().config as object), ...over }) as EvalRunConfig;

const preview = (over: Partial<EvalPromotePreview> = {}): EvalPromotePreview => ({
  run_id: "run-1",
  is_current: false,
  frozen: config({ model: "gpt-4.1", system_prompt: "old" }),
  current: config({ model: "gpt-5", system_prompt: "new" }),
  omitted_skills: [{ id: "k1", name: "Auth review" }],
  skills_not_rolled_back: [{ id: "k2", name: "SQL", run_version: 2, current_version: 4 }],
  ...over,
});

const mutation = (over: Record<string, unknown> = {}) => ({
  mutate: vi.fn(),
  isPending: false,
  data: undefined,
  error: null,
  ...over,
});

const open = (run: EvalRun = makeRun(), pv: EvalPromotePreview | undefined = preview(), m = mutation()) => {
  hooks.preview.mockReturnValue({ data: pv, isError: false, refetch: vi.fn() });
  hooks.promote.mockReturnValue(m);
  const onClose = vi.fn();
  renderIntl(<PromoteDialog run={run} onClose={onClose} />);
  return { m, onClose };
};

beforeEach(() => {
  hooks.preview.mockReset();
  hooks.promote.mockReset();
});
afterEach(cleanup);

describe("PromoteDialog", () => {
  it("shows the frozen vs current diff, omitted and not-rolled-back skills, and promotes on confirm (AC-70, AC-72)", () => {
    const { m } = open();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Promote v7");
    expect(dialog).toHaveTextContent("Model: gpt-5 → gpt-4.1");
    expect(dialog).toHaveTextContent("- new");
    expect(dialog).toHaveTextContent("+ old");
    expect(dialog).toHaveTextContent("Auth review — deleted, will be omitted");
    expect(dialog).toHaveTextContent("SQL: now s4, run used s2 — skill body not rolled back");

    fireEvent.click(screen.getByRole("button", { name: "Promote" }));
    expect(m.mutate).toHaveBeenCalledWith("run-1");
  });

  it("uses the restore wording for a skill run and says the host agent is unchanged (AC-74)", () => {
    const skillRun = makeRun({
      owner_kind: "skill",
      config_version: 3,
      config: {
        kind: "skill",
        skill_id: "s1",
        skill_version: 3,
        skill_body: "body",
        fingerprint: "f",
        host_agent: { id: "h", name: "H", version: 1, provider: "p", model: "m", strategy: "s", system_prompt: "x" },
      },
    });
    open(skillRun, preview({ omitted_skills: [], skills_not_rolled_back: [] }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Restore s3");
    expect(dialog).toHaveTextContent("The skill body is restored to s3; the host agent is unchanged.");
    expect(screen.getByRole("button", { name: "Restore" })).toBeEnabled();
  });

  it("disables confirmation when the run is already the current config", () => {
    open(makeRun(), preview({ is_current: true }));
    expect(screen.getByText("This run already matches the current config.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Promote" })).toBeDisabled();
  });

  it("reports the new version after success and closes on Escape", () => {
    const { onClose } = open(
      makeRun(),
      preview(),
      mutation({
        data: { owner_kind: "agent", owner_id: "a", new_version: 8, promoted_from_run_id: "run-1", omitted_skills: [], skills_not_rolled_back: [] },
      }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("Promoted — the agent is now at v8.");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});
