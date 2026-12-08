import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { OnboardingDiagram } from "@devdigest/shared";
import onboarding from "../../../../../../../messages/en/onboarding.json";

vi.mock("@/components/mermaid-diagram", () => ({
  MermaidDiagram: ({ chart, describedBy }: { chart: string; describedBy?: string }) => (
    <div data-testid="diagram" data-described-by={describedBy}>
      {chart}
    </div>
  ),
}));

import { ArchitectureSection } from "./ArchitectureSection";

const diagram: OnboardingDiagram = {
  components: [
    { id: "c0", label: "client", path: null },
    { id: "c1", label: "server", path: "src/server.ts" },
    { id: "c2", label: "db", path: null },
  ],
  connections: [
    { from: "c0", to: "c1" },
    { from: "c1", to: "c2" },
  ],
};

const renderIt = (paragraphs: string[], d: OnboardingDiagram | null) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ onboarding }}>
      <ArchitectureSection paragraphs={paragraphs} diagram={d} />
    </NextIntlClientProvider>,
  );

describe("ArchitectureSection", () => {
  it("renders paragraphs with path code, the diagram and its hidden text alternative", () => {
    const { container } = renderIt(["Requests enter through `src/server.ts`."], diagram);
    expect(screen.getByText("src/server.ts").tagName).toBe("CODE");
    const el = screen.getByTestId("diagram");
    expect(el).toHaveTextContent("flowchart LR");
    const desc = container.querySelector(`[id="${el.getAttribute("data-described-by")}"]`);
    expect(desc).toHaveTextContent("Components: client (external service), src/server.ts (code), db (external service). Connections: client → src/server.ts, src/server.ts → db.");
    expect(screen.queryByText("Diagram not available for this tour.")).not.toBeInTheDocument();
  });

  it("says the diagram is unavailable when there is none, and keeps scripts inert", () => {
    const { container } = renderIt(["<script>alert(1)</script> plain"], null);
    expect(screen.getByText("Diagram not available for this tour.")).toBeInTheDocument();
    expect(screen.queryByTestId("diagram")).not.toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
  });
});
