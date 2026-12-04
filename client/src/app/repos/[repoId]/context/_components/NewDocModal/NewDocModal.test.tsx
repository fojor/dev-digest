import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import context from "../../../../../../../messages/en/context.json";
import { NewDocModal } from "./NewDocModal";

const fetchMock = vi.fn<typeof fetch>();
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const err = (status: number, code: string, details?: unknown) => json({ error: { code, message: code, details } }, status);
const onCreated = vi.fn();
const onClose = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  onCreated.mockReset();
  onClose.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const posts = () => fetchMock.mock.calls.filter(([, i]) => i?.method === "POST").map(([, i]) => JSON.parse(String(i!.body)));

const renderModal = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <NextIntlClientProvider locale="en" messages={{ context }}>
        <NewDocModal repoId="r1" defaultFolder="docs" onClose={onClose} onCreated={onCreated} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );

const fill = () => {
  fireEvent.change(screen.getByLabelText("File name"), { target: { value: "plan.md" } });
  fireEvent.change(screen.getByLabelText("Markdown"), { target: { value: "# Plan" } });
};

describe("NewDocModal", () => {
  it("posts folder, name and content, then reports the created path", async () => {
    fetchMock.mockResolvedValueOnce(json({ path: "docs/plan.md" }, 201));
    renderModal();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith("docs/plan.md"));
    expect(posts()).toEqual([{ folder: "docs", name: "plan.md", content: "# Plan" }]);
  });

  it("resets the form after a successful create", async () => {
    fetchMock.mockResolvedValueOnce(json({ path: "docs/plan.md" }, 201));
    renderModal();
    fireEvent.change(screen.getByLabelText("Folder"), { target: { value: "other" } });
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(screen.getByLabelText("File name")).toHaveValue("");
    expect(screen.getByLabelText("Markdown")).toHaveValue("");
    expect(screen.getByLabelText("Folder")).toHaveValue("docs");
  });

  it("asks before replacing: confirm resends with overwrite, cancel sends nothing more", async () => {
    fetchMock.mockResolvedValueOnce(err(409, "context_doc_exists"));
    renderModal();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByText("A file with this path already exists — replace it?")).toBeInTheDocument();
    const dialogs = screen.getAllByRole("dialog");
    fireEvent.click(within(dialogs[dialogs.length - 1]!).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Replace existing file?")).toBeNull());
    expect(posts()).toHaveLength(1);

    fetchMock.mockResolvedValueOnce(err(409, "context_doc_exists")).mockResolvedValueOnce(json({ path: "docs/plan.md" }, 201));
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    fireEvent.click(await screen.findByRole("button", { name: "Replace" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(posts()[posts().length - 1]).toMatchObject({ overwrite: true });
  });

  it("shows the reason when the path is refused", async () => {
    fetchMock.mockResolvedValueOnce(err(422, "context_path_rejected", { reason: "outside_roots" }));
    renderModal();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The path is outside the context roots.");
    expect(onCreated).not.toHaveBeenCalled();
  });
});
