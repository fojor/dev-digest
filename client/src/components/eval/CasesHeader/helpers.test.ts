import { describe, expect, it } from "vitest";
import { passingTone } from "./helpers";

describe("passingTone", () => {
  it("is ok when every confirmed case passed, warn when some did not, muted with no cases", () => {
    expect(passingTone(5, 5)).toBe("ok");
    expect(passingTone(3, 5)).toBe("warn");
    expect(passingTone(0, 5)).toBe("warn");
    expect(passingTone(0, 0)).toBe("muted");
  });
});
