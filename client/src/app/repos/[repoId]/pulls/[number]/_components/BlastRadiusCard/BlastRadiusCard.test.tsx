import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PrBlastRadius } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/blast.json";

const blast: { data: PrBlastRadius | undefined; isLoading: boolean; isError: boolean } = {
  data: undefined,
  isLoading: false,
  isError: false,
};
const resyncMutate = vi.fn();
vi.mock("@/lib/hooks/blast", () => ({
  usePrBlast: () => ({ ...blast, refetch: vi.fn() }),
  usePrHistory: () => ({ data: { history: [] }, isLoading: false, isError: false }),
  blastQueries: { forPull: (id: string) => ({ queryKey: ["pr-blast", id] }) },
}));
vi.mock("@/lib/hooks/repo-intel", () => ({
  useResyncRepoIntel: (repoId: string) => ({
    isPending: false,
    mutate: () => resyncMutate(repoId),
  }),
  useRepoIntelStatus: () => ({ data: { updatedAt: "1", lastIndexedSha: "x" } }),
}));

import { BlastRadiusCard } from "./BlastRadiusCard";

afterEach(() => {
  cleanup();
  resyncMutate.mockClear();
});

const DATA: PrBlastRadius = {
  pr_id: "p1",
  changed_symbols: [
    { name: "rateLimit", file: "src/middleware/ratelimit.ts", kind: "function" },
    { name: "bucketKey", file: "src/middleware/ratelimit.ts", kind: "function" },
  ],
  downstream: [
    {
      symbol: "rateLimit",
      callers: [
        { name: "publicRouter", file: "src/api/public/index.ts", line: 23 },
        { name: "webhookHandler", file: "src/api/public/webhooks.ts", line: 45 },
      ],
      endpoints_affected: ["GET /api/public/items"],
      crons_affected: ["reset-rate-buckets (hourly)"],
    },
    {
      symbol: "bucketKey",
      callers: [{ name: "healthCheck", file: "src/api/public/health.ts", line: 11 }],
      endpoints_affected: ["GET /api/public/health"],
      crons_affected: [],
    },
  ],
  summary: "x",
  stats: { symbols: 2, callers: 3, endpoints: 2, crons: 1 },
  degraded: false,
  reason: null,
  indexed_sha: "idx123",
  max_callers_per_symbol: 20,
  facts_by_file: {},
};

function renderCard() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ blast: messages }}>
        <BlastRadiusCard prId="p1" repoId="repo1" repoFullName="o/r" headSha="head1" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("BlastRadiusCard", () => {
  it("shows stats, an expanded first symbol with real links and separate chip rows", () => {
    blast.data = DATA;
    renderCard();

    const card = screen.getByTestId("blast-radius-card");
    expect(within(card).getByText("3")).toBeInTheDocument();
    const headers = screen.getAllByRole("button", { expanded: true });
    expect(headers).toHaveLength(1);
    expect(screen.getByRole("button", { name: /rateLimit\(\)/ })).toHaveAttribute("aria-expanded", "true");
    const second = screen.getByRole("button", { name: /bucketKey\(\)/ });
    expect(second).toHaveAttribute("aria-expanded", "false");

    const link = screen.getByRole("link", { name: "src/api/public/index.ts:23" });
    expect(link).toHaveAttribute("href", "https://github.com/o/r/blob/idx123/src/api/public/index.ts#L23");
    expect(link).toHaveAttribute("target", "_blank");

    const endpoint = screen.getByText("GET /api/public/items");
    const cron = screen.getByText("reset-rate-buckets (hourly)");
    expect(endpoint.parentElement).not.toBe(cron.parentElement);

    fireEvent.click(second);
    expect(second).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("GET /api/public/health")).toBeInTheDocument();
  });

  it("switches to the graph view and back", () => {
    blast.data = { ...DATA, facts_by_file: { "src/api/public/index.ts": { endpoints: ["GET /api/public/items"], crons: [] } } };
    renderCard();
    const graphBtn = screen.getByRole("button", { name: "graph" });
    expect(graphBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(graphBtn);
    expect(graphBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("img", { name: "Blast radius graph" })).toBeInTheDocument();
    expect(screen.getByText("changed symbol")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "tree" }));
    expect(screen.queryByRole("img", { name: "Blast radius graph" })).not.toBeInTheDocument();
  });

  it("shows the no-callers text", () => {
    blast.data = { ...DATA, downstream: [] };
    renderCard();
    expect(screen.getByText("2 changed symbol(s), no downstream callers found.")).toBeInTheDocument();
  });

  it("shows the partial-index badge and resyncs; flag_off has no Resync", () => {
    blast.data = { ...DATA, degraded: true, reason: "index_partial" };
    renderCard();
    expect(screen.getByText("Index incomplete · index is partial")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resync" }));
    expect(resyncMutate).toHaveBeenCalledWith("repo1");
    cleanup();

    blast.data = { ...DATA, changed_symbols: [], downstream: [], degraded: true, reason: "flag_off" };
    renderCard();
    expect(screen.getByText(/Index incomplete/)).toBeInTheDocument();
    expect(screen.getByText(/can't be shown/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resync" })).not.toBeInTheDocument();
  });
});
