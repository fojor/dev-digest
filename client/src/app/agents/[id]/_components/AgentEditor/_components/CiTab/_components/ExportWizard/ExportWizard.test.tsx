import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import ci from "../../../../../../../../../../messages/en/ci.json";

const mocks = vi.hoisted(() => ({
  zipMutate: vi.fn(),
  zipState: { isSuccess: false },
}));

vi.mock("@/lib/hooks/core", () => ({
  useRepos: () => ({ data: [{ id: "r1", full_name: "acme/api" }] }),
}));
vi.mock("@/lib/hooks/ci", () => ({
  useCiTarget: (_a: string, repoId: string | null) => ({
    data: repoId
      ? {
          repo: { id: "r1", full_name: "acme/api", default_branch: "main", visibility: "private" },
          model: { provider: "openai", model: "gpt-4.1", openrouter_id: "openai/gpt-4.1" },
          other_agent: null,
          secrets: { OPENROUTER_API_KEY: "set" },
          check_name: "devdigest-review",
        }
      : undefined,
    isFetching: false,
  }),
  useCiPreview: (_a: string, req: unknown) => ({
    data: req
      ? {
          files: [
            { path: ".github/workflows/devdigest-review.yml", kind: "workflow", editable: true, contents: "name: gen", size_bytes: 9, runner_version: null },
          ],
        }
      : undefined,
    isFetching: false,
    isError: false,
  }),
  useCiWorkflowCheck: () => ({ data: { errors: [], warnings: [] }, isFetching: false }),
  useCiInstall: () => ({ mutate: vi.fn(), isPending: false, data: undefined, error: null }),
  useCiZip: () => ({ mutate: mocks.zipMutate, isPending: false, isSuccess: mocks.zipState.isSuccess, error: null }),
}));

import { ExportWizard } from "./ExportWizard";

beforeEach(() => {
  mocks.zipState.isSuccess = false;
  mocks.zipMutate.mockReset();
});
afterEach(cleanup);

function renderWizard(onClose = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={{ ci }}>
      <ExportWizard agentId="a1" agentName="Security Reviewer" onClose={onClose} />
    </NextIntlClientProvider>
  );
  return { onClose };
}

const next = () => fireEvent.click(screen.getByRole("button", { name: /Continue/ }));

describe("ExportWizard", () => {
  it("AC1 / NFR7: title, subtitle, four steps, and the step announcement follows Continue", () => {
    renderWizard();
    expect(screen.getByText("Export to CI")).toBeInTheDocument();
    expect(screen.getByText("Run Security Reviewer automatically on pull requests")).toBeInTheDocument();
    for (const label of ["Target", "Preview", "Configure", "Install"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.getByRole("status")).toHaveTextContent("Step 1 of 4, Target");
    expect(screen.getByRole("button", { name: /Continue/ })).toBeDisabled();

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "r1" } });
    next();
    expect(screen.getByRole("status")).toHaveTextContent("Step 2 of 4, Preview");
  });

  it("AC11: a Configure change after a manual edit asks first; 'Keep my edits' leaves the option unchanged", async () => {
    renderWizard();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "r1" } });
    next();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "name: edited" } });
    // Continue unlocks once the debounced workflow check has settled.
    await waitFor(() => expect(screen.getByRole("button", { name: /Continue/ })).toBeEnabled());
    next();
    fireEvent.click(screen.getByRole("radio", { name: /None/ }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /GitHub review/ })).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Keep my edits" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /GitHub review/ })).toBeChecked();

    fireEvent.click(screen.getByRole("radio", { name: /None/ }));
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    expect(screen.getByRole("radio", { name: /None/ })).toBeChecked();
  });

  it("AC16: choosing the zip and installing downloads the blob through an object URL", () => {
    const create = vi.fn(() => "blob:x");
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    mocks.zipMutate.mockImplementation((_req: unknown, opts: { onSuccess: (r: { blob: Blob; filename: string }) => void }) =>
      opts.onSuccess({ blob: new Blob(["z"]), filename: "devdigest-ci-api.zip" })
    );
    renderWizard();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "r1" } });
    next();
    next();
    next();
    fireEvent.click(screen.getAllByRole("radio")[1]!);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Install" }));
    });
    expect(mocks.zipMutate).toHaveBeenCalled();
    expect(create).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });
});
