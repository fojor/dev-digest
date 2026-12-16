import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { CiTargetCheck, Repo } from "@devdigest/shared";
import ci from "../../../../../../../../../../../../messages/en/ci.json";
import { TargetStep } from "./TargetStep";

afterEach(cleanup);

const REPOS = [{ id: "r1", full_name: "acme/api" }] as unknown as Repo[];
const target = (over: Partial<CiTargetCheck> = {}): CiTargetCheck => ({
  repo: { id: "r1", full_name: "acme/api", default_branch: "main", visibility: "private" },
  model: { provider: "openai", model: "gpt-4.1", openrouter_id: "openai/gpt-4.1" },
  other_agent: null,
  secrets: { OPENROUTER_API_KEY: "set" },
  check_name: "devdigest-review",
  ...over,
});

function setup(props: Partial<React.ComponentProps<typeof TargetStep>> = {}) {
  const onRepo = vi.fn();
  const onConfirmReplace = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ ci }}>
      <TargetStep
        repos={REPOS}
        repoId={null}
        target={undefined}
        targetLoading={false}
        confirmReplace={false}
        onRepo={onRepo}
        onConfirmReplace={onConfirmReplace}
        {...props}
      />
    </NextIntlClientProvider>
  );
  return { onRepo, onConfirmReplace };
}

describe("TargetStep", () => {
  it("AC2 / AC3: only GitHub Actions (recommended, selected); picking a repo reports its id", () => {
    const { onRepo } = setup();
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(1);
    expect(radios[0]).toHaveAttribute("aria-checked", "true");
    expect(radios[0]).toHaveTextContent("GitHub Actions");
    expect(radios[0]).toHaveTextContent("recommended");
    expect(screen.queryByText("CircleCI")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "r1" } });
    expect(onRepo).toHaveBeenCalledWith("r1");
  });

  it("AC41: shows the OpenRouter message when the model has no OpenRouter id", () => {
    setup({
      repoId: "r1",
      target: target({ model: { provider: "x", model: "weird-1", openrouter_id: null } }),
    });
    expect(screen.getByRole("alert")).toHaveTextContent("weird-1 is not available on OpenRouter");
  });

  it("AC42: asks to replace another agent and reports the confirmation", () => {
    const { onConfirmReplace } = setup({
      repoId: "r1",
      target: target({ other_agent: { name: "Perf Reviewer", source: "installation" } }),
    });
    expect(screen.getByText("acme/api already runs Perf Reviewer; replace it?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(onConfirmReplace).toHaveBeenCalledWith(true);
  });
});
