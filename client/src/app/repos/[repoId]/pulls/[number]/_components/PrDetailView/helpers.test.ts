import { describe, expect, it } from "vitest";
import { fileFocusUrl, parseFocusParams, withoutFocus } from "./helpers";

describe("fileFocusUrl", () => {
  it("encodes paths with spaces and #", () => {
    const url = fileFocusUrl("r1", 7, "docs/my file #1.md", 12);
    expect(url).toBe("/repos/r1/pulls/7?tab=diff&file=docs%2Fmy%20file%20%231.md&line=12");
    const sp = new URLSearchParams(url.split("?")[1]);
    expect(sp.get("file")).toBe("docs/my file #1.md");
  });

  it("omits line when null", () => {
    expect(fileFocusUrl("r1", 7, "a.ts", null)).toBe("/repos/r1/pulls/7?tab=diff&file=a.ts");
  });
});

describe("parseFocusParams", () => {
  const files = ["src/a.ts", "docs/my file #1.md"];

  it("returns path and line for a PR file", () => {
    expect(parseFocusParams("tab=diff&file=src%2Fa.ts&line=4", files)).toEqual({ path: "src/a.ts", line: 4 });
    expect(parseFocusParams(fileFocusUrl("r", 1, "docs/my file #1.md", 2).split("?")[1]!, files)).toEqual({
      path: "docs/my file #1.md",
      line: 2,
    });
  });

  it("is null for a path that is not in the PR and for ../x", () => {
    expect(parseFocusParams("file=other.ts", files)).toBeNull();
    expect(parseFocusParams("file=..%2Fx", files)).toBeNull();
    expect(parseFocusParams("tab=diff", files)).toBeNull();
  });

  it("gives a null line for a non-numeric or non-positive line", () => {
    expect(parseFocusParams("file=src%2Fa.ts&line=abc", files)).toEqual({ path: "src/a.ts", line: null });
    expect(parseFocusParams("file=src%2Fa.ts&line=0", files)).toEqual({ path: "src/a.ts", line: null });
  });
});

describe("withoutFocus", () => {
  it("drops file and line and keeps tab and trace", () => {
    expect(withoutFocus("tab=diff&file=a.ts&line=3&trace=run1")).toBe("tab=diff&trace=run1");
  });
});
