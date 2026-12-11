import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalOwnerDashboard } from "@devdigest/shared";
import { makeRun, messages as evalMessages } from "@/components/eval/test-utils";
import evalDashboard from "../../../../../messages/en/evalDashboard.json";
import { OwnerDashboardView } from "./OwnerDashboardView";

const hooks = vi.hoisted(() => ({ dashboard: vi.fn(), agents: vi.fn(), skills: vi.fn(), id: { current: "agent-1" } }));
vi.mock("@/lib/hooks/eval", () => ({
  useOwnerEvalDashboard: hooks.dashboard,
  useStartOwnerRun: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
  useEvalCompare: () => ({ data: undefined, isError: false, refetch: vi.fn() }),
  useEvalPromotePreview: () => ({ data: undefined, isError: false, refetch: vi.fn() }),
  usePromoteRun: () => ({ mutate: vi.fn(), isPending: false, data: undefined, error: null }),
  activeRunIdOf: () => null,
}));
vi.mock("@/lib/hooks/agents", () => ({ useAgents: hooks.agents }));
vi.mock("@/lib/hooks/skills", () => ({ useSkills: hooks.skills }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: hooks.id.current }),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const newer = makeRun({ id: "r2", started_at: "2026-05-29T09:14:00.000Z" });
const older = makeRun({ id: "r1", started_at: "2026-05-19T09:14:00.000Z", config_version: 6 });

const dashboard = (kind: "agent" | "skill"): EvalOwnerDashboard => ({
  owner: { kind, id: hooks.id.current, name: "Owner", model: "gpt-4.1" },
  current_config: { version: 8, fingerprint: "fp-8", note: null },
  confirmed_cases: 4,
  latest: newer,
  deltas: null,
  sparkline: [],
  trend: [],
  regression: null,
  runs: [newer, older],
});

beforeEach(() => {
  hooks.agents.mockReturnValue({
    data: [
      { id: "agent-1", name: "Security Reviewer", model: "gpt-4.1" },
      { id: "agent-2", name: "Performance Reviewer", model: "gpt-4o" },
    ],
  });
  hooks.skills.mockReturnValue({ data: [{ id: "skill-1", name: "SQL safety" }] });
});
afterEach(cleanup);

const mount = (kind: "agent" | "skill") => {
  hooks.dashboard.mockReturnValue({ data: dashboard(kind), isError: false, refetch: vi.fn() });
  return render(
    <NextIntlClientProvider locale="en" messages={{ ...evalMessages, evalDashboard }}>
      <OwnerDashboardView ownerKind={kind} />
    </NextIntlClientProvider>,
  );
};

describe("OwnerDashboardView", () => {
  it("shows the agent with back link, model chip and runs newest first with checkboxes (AC-44)", () => {
    hooks.id.current = "agent-1";
    mount("agent");
    expect(screen.getByRole("heading", { name: "Security Reviewer" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /All agents/ })).toHaveAttribute("href", "/eval");
    const titleRow = screen.getByRole("heading", { name: "Security Reviewer" }).parentElement!;
    expect(within(titleRow).getByText("gpt-4.1")).toBeInTheDocument();
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText("2026-05-29 09:14")).toBeInTheDocument();
    expect(within(rows[0]!).getByRole("checkbox")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Switch agent" })).toBeInTheDocument();
  });

  it("shows the run/case subtitle under the title, outside the title row", () => {
    hooks.id.current = "agent-1";
    mount("agent");
    const subtitle = screen.getByText("Regression harness · 2 runs on the 4-case set");
    const titleRow = screen.getByRole("heading", { name: "Security Reviewer" }).parentElement!;
    expect(titleRow).not.toContainElement(subtitle);
  });

  it("renders the skill owner variant with the same sections (AC-75)", () => {
    hooks.id.current = "skill-1";
    mount("skill");
    expect(screen.getByRole("heading", { name: "SQL safety" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /All skills/ })).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Recall" })).toBeInTheDocument();
  });
});
