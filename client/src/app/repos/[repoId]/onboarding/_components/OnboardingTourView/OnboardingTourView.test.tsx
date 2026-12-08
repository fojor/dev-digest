import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider, notifyManager } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import type { OnboardingTour, OnboardingView } from "@devdigest/shared";
import onboarding from "../../../../../../../messages/en/onboarding.json";
import shell from "../../../../../../../messages/en/shell.json";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useParams: () => ({ repoId: "r1" }),
  usePathname: () => "/repos/r1/onboarding",
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children, crumb }: { children: React.ReactNode; crumb: Array<{ label: string }> }) => (
    <div>
      <nav aria-label="breadcrumb">{crumb.map((c) => c.label).join(" › ")}</nav>
      {children}
    </div>
  ),
}));
vi.mock("@/lib/repo-context", () => ({ useRepoNotFound: () => false }));
vi.mock("@/components/mermaid-diagram", () => ({ MermaidDiagram: () => <div data-testid="diagram" /> }));

import { OnboardingTourView } from "./OnboardingTourView";

const tour: OnboardingTour = {
  commit_sha: "abc123",
  files_indexed: 12450,
  index_partial: true,
  generated_at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
  architecture: { status: "ok", paragraphs: ["Runs through `src/server.ts`."], diagram: null },
  critical_paths: { status: "ok", items: [{ path: "src/server.ts", kind: "file", reason: "Bootstrap" }] },
  run_locally: { status: "ok", items: [{ command: "pnpm install", source: "README.md" }] },
  reading_path: { status: "failed" },
};

const view = (o: Partial<OnboardingView> & { running?: boolean; failure?: OnboardingView["generation"]["failure"] } = {}): OnboardingView => ({
  repo_full_name: "acme/payments-api",
  repo_name: "payments-api",
  readiness: "ready",
  provider: "openrouter",
  latest_indexed_sha: "abc123",
  stale: false,
  generation: {
    status: o.running ? "running" : o.failure ? "failed" : "idle",
    trigger: o.running ? "manual" : null,
    started_at: null,
    failure: o.failure ?? null,
  },
  tour: null,
  ...(({ running: _r, failure: _f, ...rest }) => rest)(o),
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fetchMock = vi.fn<typeof fetch>();

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ onboarding, shell }}>
        <OnboardingTourView />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  notifyManager.setScheduler((cb) => setTimeout(cb, 0));
});

describe("OnboardingTourView", () => {
  it("shows the empty state and POSTs generate on click, then Generating… disabled", async () => {
    fetchMock.mockImplementation(async (_u, init) =>
      init?.method === "POST" ? json(view({ running: true }), 202) : json(view()),
    );
    renderView();
    expect(await screen.findByText("Generate onboarding tour", { selector: "h2" })).toBeInTheDocument();
    expect(screen.getByText(/five-section tour/)).toBeInTheDocument();
    const btn = screen.getByRole("button", { name: "Generate onboarding tour" });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(await screen.findByRole("button", { name: "Generating…" })).toBeDisabled();
    const post = fetchMock.mock.calls.find(([, i]) => i?.method === "POST");
    expect(String(post![0])).toMatch(/\/repos\/r1\/onboarding\/generate$/);
  });

  it("renders the tour header, subtitle, cards and the changed banner; Regenerating… keeps the tour", async () => {
    fetchMock.mockResolvedValue(json(view({ tour, stale: true, running: true })));
    renderView();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Onboarding for payments-api");
    expect(screen.getByRole("navigation", { name: "breadcrumb" })).toHaveTextContent("acme/payments-api › Onboarding Tour");
    expect(screen.getByText("Generated from index of 12,450 files · last refreshed 2h ago · partial index")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Regenerating…" })).toBeDisabled();
    expect(screen.getByText("This repository has changed since the tour was generated.")).toBeInTheDocument();
    expect(screen.getByText("pnpm install")).toBeInTheDocument();
    expect(screen.getByText("This section could not be generated. Try Regenerate.")).toBeInTheDocument();
    expect(screen.getAllByRole("region").length).toBe(5);
  });

  it("shows the generation error with Try again and keeps the saved tour", async () => {
    fetchMock.mockImplementation(async (_u, init) =>
      init?.method === "POST" ? json(view({ tour, running: true }), 202) : json(view({ tour, failure: "timeout" })),
    );
    renderView();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn’t generate the onboarding tour: The model took too long to answer.");
    expect(screen.getByText("pnpm install")).toBeInTheDocument();
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([, i]) => i?.method === "POST")).toBe(true));
  });

  it("shows readiness notices with the action disabled", async () => {
    fetchMock.mockResolvedValue(json(view({ readiness: "not_ready", tour })));
    const first = renderView();
    expect(await screen.findByText("Repository is not ready yet")).toBeInTheDocument();
    expect(screen.queryByText("pnpm install")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Regenerate" })).toBeDisabled();
    first.unmount();

    fetchMock.mockResolvedValue(json(view({ readiness: "nothing_to_tour" })));
    const second = renderView();
    expect(await screen.findByText(/Nothing to tour: no source files/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate onboarding tour" })).toBeDisabled();
    second.unmount();

    fetchMock.mockResolvedValue(json(view({ readiness: "no_api_key" })));
    renderView();
    expect(await screen.findByText(/Add an API key for OpenRouter in Settings/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Settings → API Keys" })).toHaveAttribute("href", "/settings/api-keys");
    expect(screen.getByRole("button", { name: "Generate onboarding tour" })).toBeDisabled();
  });

  it("picks up a finished generation without a reload", async () => {
    vi.useFakeTimers();
    notifyManager.setScheduler(queueMicrotask);
    let calls = 0;
    fetchMock.mockImplementation(async () => json(++calls === 1 ? view({ running: true }) : view({ tour })));
    renderView();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByRole("button", { name: "Generating…" })).toBeDisabled();
    await act(() => vi.advanceTimersByTimeAsync(2000));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByText("pnpm install")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Regenerate" })).toBeEnabled();
  });
});
