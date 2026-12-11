import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalCaseLink, FindingRecord } from "@devdigest/shared";
import evalCases from "../../../../../../../../messages/en/evalCases.json";

const draft = { name: "draft-case" };
const stored = { id: "c1", name: "stored-case" };
vi.mock("@/lib/hooks/eval", () => ({
  useEvalCaseDraft: (_id: string, enabled: boolean) => ({ data: enabled ? draft : undefined, isError: false }),
  useEvalCase: () => ({ data: stored, isError: false }),
}));
vi.mock("@/components/eval/EvalCaseModal", () => ({
  EvalCaseModal: (p: { mode: string; onClose: () => void }) => (
    <div role="dialog" aria-label={p.mode}>
      <button onClick={p.onClose}>close-modal</button>
    </div>
  ),
}));

import { TurnIntoEvalAction } from "./TurnIntoEvalAction";

afterEach(cleanup);

const FINDING = {
  id: "f1",
  accepted_at: null,
  dismissed_at: null,
} as FindingRecord;

const mount = (ui: React.ReactElement) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ evalCases }}>
      {ui}
    </NextIntlClientProvider>,
  );

describe("TurnIntoEvalAction", () => {
  it("is enabled for accepted and dismissed findings and opens the create modal (AC-1)", () => {
    for (const decided of [{ accepted_at: "2026-01-01" }, { dismissed_at: "2026-01-01" }]) {
      mount(<TurnIntoEvalAction finding={{ ...FINDING, ...decided }} agentId="a1" />);
      const btn = screen.getByRole("button", { name: "Turn into eval case" });
      expect(btn).toBeEnabled();
      fireEvent.click(btn);
      expect(screen.getByRole("dialog", { name: "create-from-draft" })).toBeInTheDocument();
      fireEvent.click(screen.getByText("close-modal"));
      expect(screen.queryByRole("dialog")).toBeNull();
      cleanup();
    }
  });

  it("is disabled with a reason until decided and without an agent (AC-2)", () => {
    mount(<TurnIntoEvalAction finding={FINDING} agentId="a1" />);
    expect(screen.getByRole("button", { name: "Turn into eval case" })).toBeDisabled();
    expect(screen.getByTitle("Accept or dismiss this finding first")).toBeInTheDocument();
    // the reason is reachable by keyboard: the disabled button cannot take focus, its wrapper can
    const group = screen.getByRole("group", { name: /Accept or dismiss this finding first/ });
    expect(group).toHaveAttribute("tabindex", "0");
    cleanup();

    // an enabled action needs no wrapper focus stop
    mount(<TurnIntoEvalAction finding={{ ...FINDING, accepted_at: "2026-01-01" }} agentId="a1" />);
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
    cleanup();

    mount(<TurnIntoEvalAction finding={{ ...FINDING, accepted_at: "2026-01-01" }} agentId={null} />);
    expect(screen.getByRole("button", { name: "Turn into eval case" })).toBeDisabled();
    expect(screen.getByTitle("The agent that produced this finding no longer exists")).toBeInTheDocument();
  });

  it("offers Open eval case for a finding that already has a case (AC-8)", () => {
    const link: EvalCaseLink = { finding_id: "f1", case_id: "c1", owner_kind: "agent", owner_id: "a1" };
    mount(<TurnIntoEvalAction finding={{ ...FINDING, accepted_at: "2026-01-01" }} agentId="a1" link={link} />);
    fireEvent.click(screen.getByRole("button", { name: "Open eval case" }));
    expect(screen.getByRole("dialog", { name: "edit" })).toBeInTheDocument();
  });
});
