import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import context from "../../../../../../../messages/en/context.json";
import { MAX_UPLOAD_BYTES } from "../../constants";
import { UploadDocsModal } from "./UploadDocsModal";

const fetchMock = vi.fn<typeof fetch>();
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  fetchMock.mockReset();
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
        <UploadDocsModal repoId="r1" defaultFolder="docs" onClose={() => {}} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );

const pick = (...files: File[]) => fireEvent.change(screen.getByLabelText("Markdown files"), { target: { files } });
const md = (name: string, body: string) => new File([body], name, { type: "text/markdown" });

describe("UploadDocsModal", () => {
  it("sends one POST per file", async () => {
    fetchMock.mockImplementation(async () => json({ path: "docs/x.md" }, 201));
    renderModal();
    pick(md("a.md", "# A"), md("b.md", "# B"));
    fireEvent.click(screen.getByRole("button", { name: "Upload" }));
    await waitFor(() => expect(screen.getByText("b.md — uploaded")).toBeInTheDocument());
    expect(posts()).toEqual([
      { folder: "docs", name: "a.md", content: "# A" },
      { folder: "docs", name: "b.md", content: "# B" },
    ]);
  });

  it("refuses a file over 1 MB before sending, naming the limit", async () => {
    renderModal();
    pick(md("big.md", "a".repeat(MAX_UPLOAD_BYTES + 1)));
    fireEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(await screen.findByText("big.md is larger than 1 MB and was not uploaded.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks per conflicting file; declining skips it", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: { code: "context_doc_exists", message: "x" } }, 409));
    renderModal();
    pick(md("a.md", "# A"));
    fireEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(await screen.findByText("A file with this path already exists — replace it?")).toBeInTheDocument();
    const cancels = screen.getAllByRole("button", { name: "Cancel" });
    fireEvent.click(cancels[cancels.length - 1]!);
    expect(await screen.findByText("a.md — skipped")).toBeInTheDocument();
    expect(posts()).toHaveLength(1);
  });
});
