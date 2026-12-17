import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../messages/en/agents.json";

let tabParam: string | null = null;

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "ag1" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => ({
    get: (k: string) => (k === "tab" ? tabParam : null),
    toString: () => (tabParam ? `tab=${tabParam}` : ""),
  }),
}));

vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({ data: [] }),
  useAgent: () => ({
    data: { id: "ag1", name: "Sec", provider: "openai", model: "gpt-4.1", enabled: true },
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useUpdateAgent: () => ({ mutate: vi.fn() }),
}));

vi.mock("../AgentEditor", () => ({
  AgentEditor: ({ tab }: { tab: string }) => <div data-testid="editor-tab">{tab}</div>,
}));

import { AgentDetailView } from "./AgentDetailView";

afterEach(() => {
  cleanup();
  tabParam = null;
});

function renderView() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents: messages }}>
      <AgentDetailView />
    </NextIntlClientProvider>,
  );
}

describe("AgentDetailView tab routing", () => {
  it("passes ?tab=ci through to the editor (CI tab reachable)", () => {
    tabParam = "ci";
    renderView();
    expect(screen.getByTestId("editor-tab")).toHaveTextContent("ci");
  });

  it("falls back to config for an unknown tab", () => {
    tabParam = "nope";
    renderView();
    expect(screen.getByTestId("editor-tab")).toHaveTextContent("config");
  });
});
