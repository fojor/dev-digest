import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import onboarding from "../../../../../../../messages/en/onboarding.json";
import { RunLocallySection } from "./RunLocallySection";

const renderIt = (items: { command: string; source: string }[]) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ onboarding }}>
      <RunLocallySection items={items} />
    </NextIntlClientProvider>,
  );

const writeText = vi.fn<(t: string) => Promise<void>>();
beforeEach(() => {
  vi.useFakeTimers();
  writeText.mockReset();
  writeText.mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("RunLocallySection", () => {
  it("shows the hint, numbers and source, copies the exact command and reverts after 2 s", async () => {
    renderIt([
      { command: "pnpm install", source: "README.md" },
      { command: "docker compose up -d", source: "docker-compose.yml" },
    ]);
    expect(screen.getByText("Commands are copied from the repository. Check them before you run them.")).toBeInTheDocument();
    expect(screen.getByText("pnpm install")).toBeInTheDocument();
    expect(screen.getByText("from README.md")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy command 2" }));
    });
    expect(writeText).toHaveBeenCalledWith("docker compose up -d");
    expect(screen.getByText("Copied")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.queryByText("Copied")).not.toBeInTheDocument();
  });

  it("shows the no-instructions message for an empty list", () => {
    renderIt([]);
    expect(screen.getByText("No run instructions found in this repository.")).toBeInTheDocument();
  });
});
