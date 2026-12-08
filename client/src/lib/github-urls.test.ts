import { describe, expect, it } from "vitest";
import { githubBlobUrl, githubTreeUrl } from "./github-urls";

describe("github urls at a commit", () => {
  it("builds blob and tree links with encoded segments", () => {
    expect(githubBlobUrl("o/r", "abc123", "src/a b/x.ts")).toBe("https://github.com/o/r/blob/abc123/src/a%20b/x.ts");
    expect(githubTreeUrl("o/r", "abc123", "src/a b")).toBe("https://github.com/o/r/tree/abc123/src/a%20b");
  });
});
