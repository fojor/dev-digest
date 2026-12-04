import { describe, expect, it } from "vitest";
import { serializeAs } from "./helpers";

describe("serializeAs", () => {
  it("lists the attached paths in order under the heading", () => {
    expect(serializeAs(["docs/b.md", "docs/a.md"])).toBe("## Project specifications\n- docs/b.md\n- docs/a.md");
  });
  it("is just the heading when nothing is attached", () => {
    expect(serializeAs([])).toBe("## Project specifications");
  });
});
