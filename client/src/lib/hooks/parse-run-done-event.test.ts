import { describe, expect, it } from "vitest";
import { parseRunDoneEvent } from "./parse-run-done-event";

describe("parseRunDoneEvent", () => {
  it("accepts a valid frame", () => {
    expect(parseRunDoneEvent(JSON.stringify({ run_id: "r1" }))).toEqual({ run_id: "r1" });
  });
  it("rejects a missing run_id", () => {
    expect(parseRunDoneEvent(JSON.stringify({ foo: 1 }))).toBeNull();
    expect(parseRunDoneEvent("null")).toBeNull();
  });
  it("rejects non-JSON and non-strings", () => {
    expect(parseRunDoneEvent(": keepalive")).toBeNull();
    expect(parseRunDoneEvent("")).toBeNull();
    expect(parseRunDoneEvent(undefined)).toBeNull();
  });
});
