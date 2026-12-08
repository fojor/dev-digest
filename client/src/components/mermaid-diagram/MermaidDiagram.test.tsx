import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MermaidDiagram } from "./MermaidDiagram";

describe("MermaidDiagram", () => {
  it("renders the fallback for input that is not a diagram, and nothing without one", async () => {
    const { unmount } = render(<MermaidDiagram chart="just prose" fallback={<p>No diagram</p>} />);
    expect(await screen.findByText("No diagram")).toBeInTheDocument();
    unmount();
    const { container } = render(<MermaidDiagram chart="just prose" />);
    expect(container).toBeEmptyDOMElement();
  });
});
