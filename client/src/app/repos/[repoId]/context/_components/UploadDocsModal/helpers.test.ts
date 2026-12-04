import { describe, expect, it } from "vitest";
import { readFileText } from "./helpers";

describe("readFileText", () => {
  it("reads a File via FileReader", async () => {
    await expect(readFileText(new File(["héllo"], "a.md"))).resolves.toBe("héllo");
  });
});
