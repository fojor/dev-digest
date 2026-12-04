import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrHistory } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/blast.json";

const hist: { data: PrHistory | undefined; isLoading: boolean; isError: boolean } = {
  data: undefined,
  isLoading: false,
  isError: false,
};
vi.mock("@/lib/hooks/blast", () => ({ usePrHistory: () => hist }));

import { PriorPrsAccordion } from "./PriorPrsAccordion";

afterEach(cleanup);

function renderIt() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ blast: messages }}>
      <PriorPrsAccordion prId="p1" repoFullName="o/r" />
    </NextIntlClientProvider>,
  );
}

describe("PriorPrsAccordion", () => {
  it("is closed with a count, then lists PRs with a link and notes as plain text", () => {
    hist.data = {
      history: [
        {
          pr_number: 101,
          title: "Add limiter",
          merged_at: "2026-05-01T10:00:00Z",
          author: "marisa",
          files_overlap: ["a.ts"],
          notes: "Adds `rateLimit` and <script>alert(1)</script>",
        },
      ],
    };
    renderIt();
    const header = screen.getByRole("button", { name: /Prior PRs touching these files/ });
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(header).toHaveTextContent("1");
    expect(screen.queryByText("Add limiter")).not.toBeInTheDocument();

    fireEvent.click(header);
    expect(screen.getByText("Add limiter")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "#101" })).toHaveAttribute("href", "https://github.com/o/r/pull/101");
    expect(screen.getByText("rateLimit").tagName).toBe("CODE");
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
    expect(screen.getByText(/marisa · merged/)).toBeInTheDocument();
  });

  it("shows the empty and error messages inside the accordion", () => {
    hist.data = { history: [] };
    hist.isError = false;
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: /Prior PRs/ }));
    expect(screen.getByText("No merged PRs touched these files.")).toBeInTheDocument();
    cleanup();

    hist.data = undefined;
    hist.isError = true;
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: /Prior PRs/ }));
    expect(screen.getByText("Couldn't load prior PRs.")).toBeInTheDocument();
    hist.isError = false;
  });
});
