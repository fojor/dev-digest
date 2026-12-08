import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import brief from "../../../../../../../../../../messages/en/brief.json";
import type { Risk } from "@devdigest/shared";
import { RiskAreasCard } from "./RiskAreasCard";

afterEach(cleanup);

const risks: Risk[] = [
  { kind: "security", title: "Auth surface touched", explanation: "Because tokens.", severity: "high", file_refs: ["src/auth.ts"] },
  { kind: "deps", title: "New dependency", explanation: "Pulls a lib.", severity: "low", file_refs: ["src/gone.ts"] },
];

const mount = (items: Risk[], onOpenFile = vi.fn()) => {
  render(
    <NextIntlClientProvider locale="en" messages={{ brief }}>
      <RiskAreasCard risks={items} changedPaths={["src/auth.ts"]} onOpenFile={onOpenFile} />
    </NextIntlClientProvider>,
  );
  return onOpenFile;
};

describe("RiskAreasCard", () => {
  it("AC11: shows each risk with a visible severity label, in the given order", () => {
    mount(risks);
    const titles = screen.getAllByText(/Auth surface touched|New dependency/).map((n) => n.textContent);
    expect(titles).toEqual(["Auth surface touched", "New dependency"]);
    expect(screen.getByText("High")).toBeTruthy();
    expect(screen.getByText("Low")).toBeTruthy();
  });

  it("AC25: the explanation is hidden until expanded", () => {
    mount(risks);
    expect(screen.queryByText("Because tokens.")).toBeNull();
    const toggle = screen.getAllByRole("button", { name: "Show explanation" })[0]!;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(screen.getByText("Because tokens.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hide explanation" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("AC26/AC27: a changed file opens Files changed; a file outside the diff shows the message", () => {
    const open = mount(risks);
    fireEvent.click(screen.getByRole("button", { name: "src/auth.ts" }));
    expect(open).toHaveBeenCalledWith("src/auth.ts", null);
    expect(screen.queryByRole("button", { name: "src/gone.ts" })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("File not in this PR's diff");
  });

  it("AC15: empty list shows the no-risks message", () => {
    mount([]);
    expect(screen.getByText("No notable risks flagged.")).toBeTruthy();
  });
});
