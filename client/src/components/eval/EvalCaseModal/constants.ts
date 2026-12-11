import type { EvalExpectation } from "@/vendor/shared/contracts/eval";

/** localStorage key of the "Run on save" toggle (AC-59). */
export const RUN_ON_SAVE_KEY = "dd-eval-run-on-save";

export const INPUT_TABS = ["diff", "files", "meta"] as const;
export type InputTab = (typeof INPUT_TABS)[number];

/** Template appended by the "Finding skeleton" button; `file` is filled in by the caller. */
export const SKELETON_EXPECTATION: Omit<EvalExpectation, "file"> = {
  kind: "must_find",
  start_line: 1,
  end_line: 1,
  severity: "WARNING",
  category: "bug",
  title: "",
};
