import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useDialogFocus } from "./useDialogFocus";

function Harness({ onClose, opener }: { onClose: () => void; opener: HTMLElement }) {
  const { ref, onKeyDown } = useDialogFocus({ onClose, returnFocusTo: opener });
  return (
    <div ref={ref} onKeyDown={onKeyDown}>
      <button>first</button>
      <button>middle</button>
      <button>last</button>
    </div>
  );
}

afterEach(cleanup);

describe("useDialogFocus", () => {
  it("NFR7: focuses in, traps Tab both ways, Escape closes, focus returns to the opener", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    const onClose = vi.fn();
    const { unmount } = render(<Harness onClose={onClose} opener={opener} />);
    const first = screen.getByRole("button", { name: "first" });
    const last = screen.getByRole("button", { name: "last" });

    expect(document.activeElement).toBe(first);

    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(last, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});
