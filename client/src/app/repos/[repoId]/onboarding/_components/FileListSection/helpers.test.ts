import { describe, expect, it } from "vitest";
import type { OnboardingFileItem } from "@devdigest/shared";
import { splitReason } from "./helpers";

const items: OnboardingFileItem[] = [
  { path: "src/server.ts", kind: "file", reason: "x" },
  { path: "src/api", kind: "dir", reason: "y" },
];

describe("splitReason", () => {
  it("returns plain text as one segment", () => {
    expect(splitReason("plain text", items)).toEqual([{ text: "plain text", code: false }]);
  });

  it("turns non-path spans into code and removes the backticks", () => {
    expect(splitReason("the `apiFetch` helper and `AppConfig`", items)).toEqual([
      { text: "the ", code: false },
      { text: "apiFetch", code: true },
      { text: " helper and ", code: false },
      { text: "AppConfig", code: true },
    ]);
  });

  it("keeps code style for a grounded path (listed file, or inside a listed folder)", () => {
    expect(splitReason("see `src/server.ts` and `src/api/users.ts`", items).filter((x) => x.code).map((x) => x.text)).toEqual([
      "src/server.ts",
      "src/api/users.ts",
    ]);
  });

  it("drops code style for an ungrounded path-like span", () => {
    expect(splitReason("see `lib/ghost.ts` now", items)).toEqual([{ text: "see lib/ghost.ts now", code: false }]);
  });

  it("leaves an unmatched backtick as text and never produces markup", () => {
    expect(splitReason("a ` b <b>x</b>", items)).toEqual([{ text: "a ` b <b>x</b>", code: false }]);
  });
});
