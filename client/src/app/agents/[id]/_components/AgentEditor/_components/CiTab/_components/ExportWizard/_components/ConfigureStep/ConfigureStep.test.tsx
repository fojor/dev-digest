import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { CiTargetCheck } from "@devdigest/shared";
import ci from "../../../../../../../../../../../../messages/en/ci.json";
import { ConfigureStep } from "./ConfigureStep";

afterEach(cleanup);

const target = (status: "set" | "not_set" | "unknown"): CiTargetCheck => ({
  repo: { id: "r1", full_name: "acme/api", default_branch: "main", visibility: "private" },
  model: { provider: "openai", model: "gpt-4.1", openrouter_id: "openai/gpt-4.1" },
  other_agent: null,
  secrets: { OPENROUTER_API_KEY: status },
  check_name: "devdigest-review",
});

function setup(props: Partial<React.ComponentProps<typeof ConfigureStep>> = {}) {
  const handlers = { onChange: vi.fn(), onConfirmChange: vi.fn(), onCancelChange: vi.fn() };
  render(
    <NextIntlClientProvider locale="en" messages={{ ci }}>
      <ConfigureStep
        triggers={["opened", "synchronize"]}
        postAs="github_review"
        target={target("not_set")}
        pendingChange={null}
        {...handlers}
        {...props}
      />
    </NextIntlClientProvider>
  );
  return handlers;
}

describe("ConfigureStep", () => {
  it("AC8 / AC9 / AC10 / AC44: defaults, three post options, both secrets, hint and secret status", () => {
    const { onChange } = setup();
    expect(screen.getByRole("checkbox", { name: "pull_request:opened" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: "pull_request:reopened" })).toHaveAttribute("aria-checked", "false");
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    expect(screen.getByRole("radio", { name: /GitHub review/ })).toBeChecked();
    expect(screen.getByText("recommended")).toBeInTheDocument();
    expect(screen.getByText("OPENROUTER_API_KEY")).toBeInTheDocument();
    expect(screen.getByText("Auto-provided by Actions")).toBeInTheDocument();
    expect(screen.getByText("not set")).toBeInTheDocument();
    expect(screen.getByText("Your OpenRouter key — the same BYO key the studio uses")).toBeInTheDocument();
    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(screen.getByText(/required status check/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /PR comment/ }));
    expect(onChange).toHaveBeenCalledWith({ kind: "post_as", value: "pr_comment" });
    fireEvent.click(screen.getByRole("checkbox", { name: "pull_request:reopened" }));
    expect(onChange).toHaveBeenCalledWith({ kind: "trigger", trigger: "reopened" });
  });

  it("AC44: an unknown secret status is shown as unknown", () => {
    setup({ target: target("unknown") });
    expect(screen.getByText("unknown")).toBeInTheDocument();
  });

  it("AC46: Copy writes the check name to the clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith("devdigest-review");
    await waitFor(() => expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument());
  });

  it("AC11: a pending change asks to replace the manual edits; both answers are reported", () => {
    const { onConfirmChange, onCancelChange } = setup({ pendingChange: { kind: "post_as", value: "none" } });
    expect(screen.getAllByText("Replace your manual edits to devdigest-review.yml?").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Keep my edits" }));
    expect(onCancelChange).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    expect(onConfirmChange).toHaveBeenCalled();
  });
});
