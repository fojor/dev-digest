import { describe, expect, it } from "vitest";
import type { OnboardingTour, OnboardingView } from "@devdigest/shared";
import { failureKey, pageState, primaryAction, subtitleOf } from "./helpers";

const tour: OnboardingTour = {
  commit_sha: "abc",
  files_indexed: 12450,
  index_partial: true,
  generated_at: "2026-12-04T10:00:00Z",
  architecture: { status: "failed" },
  critical_paths: { status: "failed" },
  run_locally: { status: "failed" },
  reading_path: { status: "failed" },
};

const view = (o: {
  readiness?: OnboardingView["readiness"];
  running?: boolean;
  tour?: boolean;
  failure?: boolean;
}): OnboardingView => ({
  repo_full_name: "o/r",
  repo_name: "r",
  readiness: o.readiness ?? "ready",
  provider: "openrouter",
  latest_indexed_sha: "abc",
  stale: false,
  generation: {
    status: o.running ? "running" : o.failure ? "failed" : "idle",
    trigger: null,
    started_at: null,
    failure: o.failure ? "timeout" : null,
  },
  tour: o.tour ? tour : null,
});

describe("pageState / primaryAction", () => {
  it("maps readiness x generation x tour", () => {
    expect(pageState(view({}))).toEqual({ showTour: false, notice: null, empty: true });
    expect(primaryAction(view({}))).toEqual({ label: "generate", disabled: false });
    expect(primaryAction(view({ running: true }))).toEqual({ label: "generating", disabled: true });
    expect(primaryAction(view({ running: true, tour: true }))).toEqual({ label: "regenerating", disabled: true });
    expect(primaryAction(view({ tour: true }))).toEqual({ label: "regenerate", disabled: false });
    expect(pageState(view({ tour: true }))).toEqual({ showTour: true, notice: null, empty: false });

    expect(pageState(view({ readiness: "not_ready", tour: true }))).toEqual({ showTour: false, notice: "not_ready", empty: false });
    expect(primaryAction(view({ readiness: "not_ready" })).disabled).toBe(true);
    expect(pageState(view({ readiness: "nothing_to_tour" }))).toEqual({ showTour: false, notice: "nothing_to_tour", empty: true });
    expect(primaryAction(view({ readiness: "nothing_to_tour" })).disabled).toBe(true);
    expect(pageState(view({ readiness: "no_api_key", tour: true }))).toEqual({ showTour: true, notice: "no_api_key", empty: false });
    expect(primaryAction(view({ readiness: "no_api_key", tour: true })).disabled).toBe(true);
  });
});

describe("subtitleOf / failureKey", () => {
  it("carries count, relative time and the partial flag", () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    expect(subtitleOf(tour, now)).toEqual({ count: 12450, ago: { key: "hours", n: 2 }, partial: true });
    expect(subtitleOf({ ...tour, index_partial: false }, now).partial).toBe(false);
  });

  it("falls back to internal_error for an unknown reason", () => {
    expect(failureKey("timeout")).toBe("timeout");
    expect(failureKey("brand_new_reason")).toBe("internal_error");
    expect(failureKey(null)).toBe("internal_error");
  });
});
