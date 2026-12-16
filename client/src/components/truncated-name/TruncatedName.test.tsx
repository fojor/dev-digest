import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TruncatedName } from "./TruncatedName";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const LONG = "A very long agent name that does not fit in its column";

function mockWidths(scroll: number, client: number) {
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(scroll);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(client);
}

describe("TruncatedName (AC38)", () => {
  it("overflowing: title holds the full text, it is focusable and shows a tooltip on focus", () => {
    mockWidths(300, 100);
    render(<TruncatedName text={LONG} />);
    const el = screen.getByText(LONG);
    expect(el).toHaveAttribute("title", LONG);
    expect(el).toHaveAttribute("tabindex", "0");
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.focus(el);
    expect(screen.getByRole("tooltip")).toHaveTextContent(LONG);
    fireEvent.blur(el);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("not overflowing: no title, no tabindex, no tooltip", () => {
    mockWidths(50, 100);
    render(<TruncatedName text="Short" />);
    const el = screen.getByText("Short");
    expect(el).not.toHaveAttribute("title");
    expect(el).not.toHaveAttribute("tabindex");
    fireEvent.focus(el);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
