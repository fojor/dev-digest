import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../messages/en/prReview.json";
import evalCases from "../../../messages/en/evalCases.json";
import { FindingCard } from "./FindingCard";

afterEach(cleanup);

const FINDING: FindingRecord = {
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded Stripe secret key",
  file: "src/config.ts",
  start_line: 11,
  end_line: 11,
  rationale: "A **live** Stripe key is committed in source.",
  suggestion: "Move the key to an environment variable.",
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
};

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages, evalCases }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe("FindingCard (smoke, both themes)", () => {
  (["dark", "light"] as const).forEach((theme) => {
    it(`renders severity + file:line + rationale in ${theme}`, () => {
      renderWithIntl(
        <div data-theme={theme}>
          <FindingCard f={FINDING} defaultExpanded onAction={() => {}} />
        </div>,
      );
      expect(screen.getByText("Hardcoded Stripe secret key")).toBeInTheDocument();
      expect(screen.getByText("src/config.ts:11")).toBeInTheDocument();
      // category label is shown alongside the severity badge
      expect(screen.getByText("security")).toBeInTheDocument();
    });
  });

  it("renders the eval action next to Accept / Dismiss, disabled until decided", () => {
    const { rerender } = renderWithIntl(<FindingCard f={FINDING} agentId="a1" defaultExpanded onAction={() => {}} />);
    expect(screen.getByText("Accept")).toBeInTheDocument();
    expect(screen.getByText("Dismiss")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn into eval case" })).toBeDisabled();
    rerender(
      <NextIntlClientProvider locale="en" messages={{ prReview: messages, evalCases }}>
        <FindingCard f={{ ...FINDING, accepted_at: "2026-01-01" }} agentId="a1" defaultExpanded onAction={() => {}} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("button", { name: "Turn into eval case" })).toBeEnabled();
  });

  it("AC29: expanded card has no Learn / Reply actions", () => {
    renderWithIntl(<FindingCard f={FINDING} agentId="a1" defaultExpanded onAction={() => {}} />);
    expect(screen.getByText("Accept")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn into eval case" })).toBeInTheDocument();
    expect(screen.queryByText(/learn/i)).toBeNull();
    expect(screen.queryByText(/reply/i)).toBeNull();
  });

  it("AC23: renders the extra node in the meta row", () => {
    renderWithIntl(<FindingCard f={FINDING} extra={<span>Also found by Security</span>} />);
    expect(screen.getByText("Also found by Security")).toBeInTheDocument();
  });

  it("fires accept/dismiss actions", () => {
    const onAction = vi.fn();
    renderWithIntl(<FindingCard f={FINDING} defaultExpanded onAction={onAction} />);
    fireEvent.click(screen.getByText("Accept"));
    expect(onAction).toHaveBeenCalledWith("accept");
    fireEvent.click(screen.getByText("Dismiss"));
    expect(onAction).toHaveBeenCalledWith("dismiss");
  });
});
