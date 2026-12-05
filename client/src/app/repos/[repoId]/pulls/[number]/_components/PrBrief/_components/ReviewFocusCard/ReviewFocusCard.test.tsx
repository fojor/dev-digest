import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import brief from "../../../../../../../../../../messages/en/brief.json";
import type { ReviewFocusItem } from "@devdigest/shared";
import { ReviewFocusCard } from "./ReviewFocusCard";

afterEach(cleanup);

const items: ReviewFocusItem[] = [
  { file: "src/a.ts", line: 12, reason: "Starts the flow." },
  { file: "src/caller.ts", line: 5, reason: "Calls the changed code." },
];

const mount = (list: ReviewFocusItem[], onOpenFile = vi.fn()) => {
  render(
    <NextIntlClientProvider locale="en" messages={{ brief }}>
      <ReviewFocusCard items={list} changedPaths={["src/a.ts"]} onOpenFile={onOpenFile} />
    </NextIntlClientProvider>,
  );
  return onOpenFile;
};

describe("ReviewFocusCard", () => {
  it("AC12/AC16/NFR5: ordered rows are buttons; a click opens the file at the line", () => {
    const open = mount(items);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    const row = screen.getByRole("button", { name: /src\/a\.ts:12 — Starts the flow\./ });
    fireEvent.click(row);
    expect(open).toHaveBeenCalledWith("src/a.ts", 12);
  });

  it("AC27/E30: a blast-only file is not a button and shows the message", () => {
    mount(items);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByText(/src\/caller\.ts:5/)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("File not in this PR's diff");
  });

  it("AC15/E8: empty list shows the no-focus message", () => {
    mount([]);
    expect(screen.getByText("No review focus items for this PR.")).toBeTruthy();
  });
});
