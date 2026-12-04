import type { OnboardingTour, OnboardingView } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { agoParts } from "@/lib/relative-time";
import { KNOWN_FAILURES } from "../../constants";

export type Notice = "not_ready" | "nothing_to_tour" | "no_api_key" | null;

/** What the page shows for a view: the tour, a notice, and/or the empty panel. */
export function pageState(view: OnboardingView): { showTour: boolean; notice: Notice; empty: boolean } {
  const hasTour = view.tour !== null;
  const notice: Notice = view.readiness === "ready" ? null : view.readiness;
  return {
    // «Repository is not ready yet» replaces the tour (AC22); other notices sit above it.
    showTour: hasTour && view.readiness !== "not_ready",
    notice,
    empty: !hasTour,
  };
}

export type ActionLabel = "generate" | "generating" | "regenerate" | "regenerating";

export function primaryAction(view: OnboardingView): { label: ActionLabel; disabled: boolean } {
  const running = view.generation.status === "running";
  const hasTour = view.tour !== null;
  const label: ActionLabel = running
    ? hasTour
      ? "regenerating"
      : "generating"
    : hasTour
      ? "regenerate"
      : "generate";
  return { label, disabled: running || view.readiness !== "ready" };
}

/** Parts of «Generated from index of N files · last refreshed …». */
export function subtitleOf(
  tour: OnboardingTour,
  now: number,
): { count: number; ago: { key: "now" | "minutes" | "hours" | "days"; n: number }; partial: boolean } {
  return { count: tour.files_indexed, ago: agoParts(tour.generated_at, now), partial: tour.index_partial };
}

/** Message key under `errors.*`; an unknown reason falls back to `internal_error`. */
export function failureKey(reason: string | null | undefined): string {
  return reason && KNOWN_FAILURES.has(reason) ? reason : "internal_error";
}

/** A request that answered «repo not found» (foreign or unknown repo). */
export function isRepoNotFound(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}
