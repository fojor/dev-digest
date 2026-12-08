import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import onboarding from "../../../../../../../messages/en/onboarding.json";
import { OnThisPage } from "./OnThisPage";

const ITEMS = [
  { id: "architecture", title: "Architecture overview" },
  { id: "critical-paths", title: "Critical paths" },
  { id: "run-locally", title: "How to run locally" },
  { id: "reading-path", title: "Guided reading path" },
  { id: "first-tasks", title: "First tasks" },
];

let callback: IntersectionObserverCallback = () => {};
class FakeObserver {
  constructor(cb: IntersectionObserverCallback) {
    callback = cb;
  }
  observe() {}
  disconnect() {}
  unobserve() {}
  takeRecords() {
    return [];
  }
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", FakeObserver);
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("OnThisPage", () => {
  it("lists the five titles in order, scrolls to a section and follows the observer", () => {
    for (const i of ITEMS) {
      const sec = document.createElement("section");
      sec.id = i.id;
      sec.scrollIntoView = vi.fn();
      document.body.appendChild(sec);
    }
    render(
      <NextIntlClientProvider locale="en" messages={{ onboarding }}>
        <OnThisPage items={ITEMS} />
      </NextIntlClientProvider>,
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(ITEMS.map((i) => i.title));
    expect(buttons[0]).toHaveAttribute("aria-current", "true");

    fireEvent.click(screen.getByRole("button", { name: "How to run locally" }));
    expect(document.getElementById("run-locally")!.scrollIntoView).toHaveBeenCalled();

    act(() => {
      callback(
        [{ isIntersecting: true, target: document.getElementById("reading-path")! } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });
    expect(screen.getByRole("button", { name: "Guided reading path" })).toHaveAttribute("aria-current", "true");
    expect(buttons[0]).not.toHaveAttribute("aria-current");
  });
});
