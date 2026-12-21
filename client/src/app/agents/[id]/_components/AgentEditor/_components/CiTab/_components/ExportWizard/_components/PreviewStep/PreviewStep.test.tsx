import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { CiPreviewFile } from "@devdigest/shared";
import ci from "../../../../../../../../../../../../messages/en/ci.json";
import { PreviewStep } from "./PreviewStep";

afterEach(cleanup);

const file = (over: Partial<CiPreviewFile>): CiPreviewFile => ({
  path: "x",
  kind: "skill",
  editable: false,
  contents: "body",
  size_bytes: 4,
  runner_version: null,
  ...over,
});
const FILES: CiPreviewFile[] = [
  file({ path: ".devdigest/agents/sec.yaml", kind: "manifest", contents: "model: openai/gpt-4.1" }),
  file({ path: ".devdigest/skills/a.md" }),
  file({ path: ".devdigest/memory.jsonl", kind: "memory", contents: "" }),
  file({ path: ".devdigest/runner/index.js", kind: "runner", contents: null, size_bytes: 2048, runner_version: "1.0.0" }),
  file({ path: ".github/workflows/devdigest-review.yml", kind: "workflow", editable: true, contents: "name: DevDigest Review" }),
];

function setup(props: Partial<React.ComponentProps<typeof PreviewStep>> = {}) {
  const onEditWorkflow = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ ci }}>
      <PreviewStep
        files={FILES}
        loading={false}
        failed={false}
        workflowText={null}
        pending={false}
        errors={[]}
        warnings={[]}
        onEditWorkflow={onEditWorkflow}
        {...props}
      />
    </NextIntlClientProvider>
  );
  return { onEditWorkflow };
}

describe("PreviewStep", () => {
  it("AC4 / AC5 / AC40: lists the files; runner shows version + size only; only the workflow is editable", () => {
    const { onEditWorkflow } = setup();
    expect(screen.getByText("FILES TO CREATE")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);

    // workflow selected by default: editable textarea + tag
    const area = screen.getByRole("textbox");
    expect(area).toHaveValue("name: DevDigest Review");
    expect(screen.getByText("editable")).toBeInTheDocument();
    fireEvent.change(area, { target: { value: "name: x" } });
    expect(onEditWorkflow).toHaveBeenCalledWith("name: x");

    fireEvent.click(screen.getByRole("button", { name: /index\.js/ }));
    expect(screen.getByText("version 1.0.0 · 2.0 KB")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText("editable")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /sec\.yaml/ }));
    expect(screen.getByText("model: openai/gpt-4.1")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("AC7: an error is listed as 'Line N: rule'; AC45: a warning is listed too", () => {
    setup({
      workflowText: "x",
      errors: [{ line: 3, rule: "forbidden_trigger" }],
      warnings: [{ line: 9, rule: "unpinned_action" }],
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Line 3: Only pull_request triggers are allowed");
    expect(screen.getByText("Line 9: This action is not pinned to a full commit SHA")).toBeInTheDocument();
  });
});
