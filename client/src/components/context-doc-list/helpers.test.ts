import { describe, expect, it } from "vitest";
import type { ContextDoc } from "@devdigest/shared";
import { attachedPaths, filterRows, moveRow, orderRows, splitPath, toggleAttached, toggledPaths } from "./helpers";

const doc = (path: string, tokens: number | null = 10): ContextDoc => ({
  path,
  folder: path.split("/").slice(0, -1).join("/"),
  type: "docs",
  tokens,
  readable: true,
  uncommitted: false,
  used_by: { agents: 0, skills: 0 },
});
const LISTING = [doc("docs/c.md"), doc("docs/a.md"), doc("docs/b.md"), doc("specs/s.md")];

describe("orderRows", () => {
  it("puts own attached first in saved order, then inherited once, then the rest by path", () => {
    const rows = orderRows(
      LISTING,
      [
        { path: "specs/s.md", state: "ok" },
        { path: "docs/b.md", state: "ok" },
      ],
      [
        { path: "docs/b.md", state: "ok", skill_id: "k", skill_name: "Sec" },
        { path: "docs/c.md", state: "ok", skill_id: "k", skill_name: "Sec" },
      ],
    );
    expect(rows.map((r) => r.path)).toEqual(["specs/s.md", "docs/b.md", "docs/c.md", "docs/a.md"]);
    expect(rows.filter((r) => r.attached)).toHaveLength(3);
    expect(rows[2]).toMatchObject({ readOnly: true, via: "Sec" });
  });

  it("keeps attached paths that are missing from the listing", () => {
    const rows = orderRows(LISTING, [{ path: "gone.md", state: "missing" }]);
    expect(rows[0]).toMatchObject({ path: "gone.md", state: "missing", tokens: null, attached: true });
  });
});

describe("payload helpers", () => {
  const rows = orderRows(
    LISTING,
    [{ path: "docs/b.md", state: "ok" }],
    [{ path: "docs/c.md", state: "ok", skill_id: "k", skill_name: "Sec" }],
  );

  it("never puts read-only rows into the payload or toggles them", () => {
    expect(attachedPaths(rows)).toEqual(["docs/b.md"]);
    expect(attachedPaths(toggleAttached(rows, "docs/c.md"))).toEqual(["docs/b.md"]);
    expect(toggledPaths(rows, "docs/c.md")).toEqual(["docs/b.md"]);
  });

  it("appends a newly ticked path and removes an unticked one", () => {
    expect(toggledPaths(rows, "docs/a.md")).toEqual(["docs/b.md", "docs/a.md"]);
    expect(toggledPaths(rows, "docs/b.md")).toEqual([]);
  });

  it("moves rows and clamps; filters by path case-insensitively", () => {
    expect(moveRow([1, 2, 3], 0, 5)).toEqual([2, 3, 1]);
    expect(moveRow([1, 2, 3], 1, 1)).toEqual([1, 2, 3]);
    expect(filterRows(rows, "SPECS").map((r) => r.path)).toEqual(["specs/s.md"]);
    expect(filterRows(rows, "A.MD").map((r) => r.path)).toEqual(["docs/a.md"]);
  });
});

describe("splitPath", () => {
  it("splits the file name from the folder prefix", () => {
    expect(splitPath("specs/api/public-api.md")).toEqual({ name: "public-api.md", folder: "specs/api/" });
    expect(splitPath("README.md")).toEqual({ name: "README.md", folder: "" });
  });
});
