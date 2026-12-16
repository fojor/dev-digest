import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { ApiError } from "@/lib/api";
import ci from "../../../../../../../../../../../../messages/en/ci.json";
import { InstallStep } from "./InstallStep";

afterEach(cleanup);

function setup(props: Partial<React.ComponentProps<typeof InstallStep>> = {}) {
  const onMethod = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ ci }}>
      <InstallStep
        repoName="acme/api"
        fileCount={5}
        visibility="private"
        method="pr"
        onMethod={onMethod}
        installError={null}
        zipError={null}
        prUrl={null}
        zipDone={false}
        {...props}
      />
    </NextIntlClientProvider>
  );
  return { onMethod };
}

describe("InstallStep", () => {
  it("AC12: two options, the PR one selected and recommended; the zip can be picked", () => {
    const { onMethod } = setup();
    const [pr, zip] = screen.getAllByRole("radio");
    expect(pr).toHaveAttribute("aria-checked", "true");
    expect(pr).toHaveTextContent("recommended");
    expect(pr).toHaveTextContent("5 generated files");
    fireEvent.click(zip!);
    expect(onMethod).toHaveBeenCalledWith("zip");
  });

  it("AC13: after success the 'View pull request' link points to the PR", () => {
    setup({ prUrl: "https://github.com/acme/api/pull/7" });
    expect(screen.getByRole("link", { name: "View pull request" })).toHaveAttribute(
      "href",
      "https://github.com/acme/api/pull/7"
    );
  });

  it("AC15: a workflow-permission failure shows its reason and offers the zip", () => {
    const { onMethod } = setup({
      installError: new ApiError("x", 502, "ci_install_failed", { reason: "workflow_permission" }),
    });
    expect(screen.getByRole("alert")).toHaveTextContent("lacks the workflow permission");
    fireEvent.click(screen.getByRole("button", { name: "Copy files as a zip" }));
    expect(onMethod).toHaveBeenCalledWith("zip");
  });

  it("AC48: a public repository shows the warning, a private one does not", () => {
    setup({ visibility: "public" });
    expect(screen.getByRole("alert")).toHaveTextContent("acme/api is public");
    cleanup();
    setup();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
