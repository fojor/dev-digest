"use client";

import React from "react";
import { useEvalRun } from "@/lib/hooks/eval";
import type { EvalCaseModalLabels } from "../case-labels";
import { s } from "./styles";

type Props = { runId: string; labels: EvalCaseModalLabels };

/** Progress of the single-case run started from the modal (AC-56); polls through the hook. */
export function RunProgress({ runId, labels }: Props) {
  const { data } = useEvalRun(runId);
  if (!data) return null;
  const { status, progress } = data.run;
  return (
    <div role="status" style={s.lastRun}>
      {labels.runProgress(labels.runStatus[status], progress.done, progress.total)}
    </div>
  );
}
