import { describe, expect, it } from "vitest";
import type { ContextDoc } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { MAX_UPLOAD_BYTES } from "./constants";
import { buildTree, classifyWriteError, formatLimit, overLimit, rootsError } from "./helpers";

const doc = (path: string): ContextDoc => ({
  path,
  folder: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "",
  type: "docs",
  tokens: 1,
  readable: true,
  uncommitted: false,
  used_by: { agents: 0, skills: 0 },
});

describe("buildTree", () => {
  it("groups by folder and sorts folders and docs by path", () => {
    const tree = buildTree([doc("specs/b.md"), doc("README.md"), doc("docs/z.md"), doc("docs/a.md")]);
    expect(tree.map((f) => f.folder)).toEqual(["", "docs", "specs"]);
    expect(tree[1]!.docs.map((d) => d.path)).toEqual(["docs/a.md", "docs/z.md"]);
  });
});

describe("upload size", () => {
  it("is over the limit only above 1 MB in UTF-8 bytes", () => {
    expect(overLimit("a".repeat(MAX_UPLOAD_BYTES), MAX_UPLOAD_BYTES)).toBe(false);
    expect(overLimit("a".repeat(MAX_UPLOAD_BYTES + 1), MAX_UPLOAD_BYTES)).toBe(true);
    expect(overLimit("é".repeat(MAX_UPLOAD_BYTES / 2 + 1), MAX_UPLOAD_BYTES)).toBe(true);
    expect(formatLimit(MAX_UPLOAD_BYTES)).toBe("1 MB");
  });
});

describe("error classification", () => {
  it("maps write errors", () => {
    expect(classifyWriteError(new ApiError("x", 409, "context_doc_exists"))).toEqual({ kind: "exists" });
    expect(classifyWriteError(new ApiError("x", 413, "context_doc_too_large"))).toEqual({ kind: "too_large" });
    expect(classifyWriteError(new ApiError("x", 422, "context_path_rejected", { reason: "not_md" }))).toEqual({
      kind: "rejected",
      reason: "not_md",
    });
    expect(classifyWriteError(new ApiError("x", 422, "context_path_rejected", { reason: "new_one" }))).toEqual({
      kind: "rejected",
      reason: "unknown",
    });
    expect(classifyWriteError(new Error("boom"))).toEqual({ kind: "other" });
  });

  it("reads the invalid roots details", () => {
    expect(rootsError(new ApiError("x", 422, "invalid_context_roots", { index: 1, pattern: "/abs", reason: "absolute" }))).toEqual({
      index: 1,
      pattern: "/abs",
      reason: "absolute",
    });
    expect(rootsError(new ApiError("x", 500, "other"))).toBeNull();
  });
});
