import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/runs.json"; // apps/web/messages/en/runs.json

// Mock the trace hooks so the drawer renders without a query client / SSE.
const TRACE: RunTrace = {
  config: { agent: "Security", version: "1", provider: "openai", model: "gpt-4.1", pr: 482, source: "local" },
  stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, cost_usd: 0.06, findings: 2, grounding: "2/2 passed" },
  prompt_assembly: { system: "You are a reviewer.", skills: "### skill", skills_tokens: 42, memory: null, specs: null, user: "Review PR #482" },
  tool_calls: [{ tool: "review_file", args: "src/config.ts", meta: "single-pass", ms: 1200 }],
  raw_output: '{"verdict":"request_changes"}',
  memory_pulled: [{ pr: 471, text: "rate-limit public endpoints" }],
  specs_read: [],
  log: [
    { t: "00.10", kind: "info", msg: "Starting review with agent Security" },
    { t: "00.90", kind: "result", msg: "Citation grounding: 2/2 passed" },
  ],
};

let current: RunTrace = TRACE;
vi.mock("@/lib/hooks/trace", () => ({
  useRunTrace: () => ({ data: current, isLoading: false }),
}));
vi.mock("@/lib/hooks/reviews", () => ({
  useRunEvents: () => ({ events: [], running: false }),
}));

import RunTraceDrawer from "./RunTraceDrawer";

afterEach(() => {
  cleanup();
  current = TRACE;
});

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <div data-theme="dark">{ui}</div>
    </NextIntlClientProvider>,
  );
}

describe("A5 Run Trace drawer (smoke)", () => {
  it("renders the trace tabs and stats", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Stats")).toBeInTheDocument();
    expect(screen.getByText("2/2 passed")).toBeInTheDocument();
    expect(screen.getByText("COST")).toBeInTheDocument();
    expect(screen.getByText("$0.060")).toBeInTheDocument();
    expect(screen.getByText("Tool calls")).toBeInTheDocument();
    // M2: the skills block shows the tokens it adds to the prompt.
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(screen.getByText("Skills (dynamic) · 42 tokens")).toBeInTheDocument();
  });

  it("switches to the live log tab", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("log"));
    // LiveLogStream renders its filter input
    expect(screen.getByPlaceholderText("Filter log…")).toBeInTheDocument();
  });

  it("shows 'none' for specs read and no Skipped row on a legacy trace without project_context", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.getByText("Specs read")).toBeInTheDocument();
    expect(screen.getByText("none")).toBeInTheDocument();
    expect(screen.queryByText("Skipped")).toBeNull();
  });

  describe("project context", () => {
    const BLOCK = '<untrusted source="project-context:docs/a.md">\nspec text\n</untrusted>';
    beforeEach(() => {
      current = {
        ...TRACE,
        specs_read: ["docs/a.md", "docs/b.md"],
        prompt_assembly: { ...TRACE.prompt_assembly, specs: BLOCK },
        project_context: {
          total_tokens: 300,
          docs: [
            { path: "docs/a.md", tokens: 120, origin: "agent", skill_name: null },
            { path: "docs/b.md", tokens: 180, origin: "skill", skill_name: "Security rules" },
          ],
          skipped: [
            { path: "docs/old.md", reason: "not_found", origin: "agent", skill_name: null },
            { path: "docs/x.md", reason: "from_the_future" as never, origin: "skill", skill_name: "Security rules" },
          ],
        },
      };
    });

    it("lists read docs in order with tokens, origin and the total; skipped docs with the reason", () => {
      renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
      expect(screen.getByText(/120 tokens/)).toHaveTextContent("agent");
      expect(screen.getByText(/180 tokens/)).toHaveTextContent("via Security rules");
      expect(screen.getByText("Total: 300 tokens")).toBeInTheDocument();
      expect(screen.getByText("Skipped")).toBeInTheDocument();
      expect(screen.getByText("docs/old.md").parentElement).toHaveTextContent("docs/old.md — not found at PR head");
      expect(screen.getByText("docs/x.md").parentElement).toHaveTextContent("docs/x.md — could not be read");
    });

    it("titles the prompt block and the fullscreen view shows the exact delimited text", () => {
      renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
      fireEvent.click(screen.getByText("Prompt assembly"));
      const title = "Project context — attached specs (untrusted) · 300 tokens";
      expect(screen.getByText(title)).toBeInTheDocument();
      const block = screen.getByText(title).closest("div")!.parentElement!;
      fireEvent.click(within(block).getByLabelText("Open fullscreen"));
      expect(screen.getAllByText((_, el) => el?.tagName === "PRE" && !!el.textContent?.includes('<untrusted source="project-context:docs/a.md">')).length).toBeGreaterThan(0);
    });
  });
});
