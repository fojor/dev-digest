/* CasesHeader — the "Eval cases" section header: N / M passing chip, Run all evals, full dashboard link.
   Shared by the agent and skill EvalsTab; the caller passes the translated labels. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { ConfirmRunDialog } from "@/components/eval/OwnerEvalOverview";
import { activeRunIdOf, useOwnerEvalDashboard, useStartOwnerRun } from "@/lib/hooks/eval";
import { isActiveRun } from "@/lib/eval-format";
import { passingTone } from "./helpers";
import { s } from "./styles";

export type CasesHeaderLabels = {
  title: string;
  passing: (passed: number, total: number) => string;
  runAll: string;
  /** Link text; the link is shown only with `dashboardHref`. */
  dashboard?: string;
};

type Props = {
  ownerKind: "agent" | "skill";
  ownerId: string;
  cases: readonly EvalCase[];
  /** Optional: the Evals tabs put this link in the metrics header instead (screen 05). */
  dashboardHref?: string;
  labels: CasesHeaderLabels;
};

export function CasesHeader({ ownerKind, ownerId, cases, dashboardHref, labels }: Props) {
  const tr = useTranslations("evalRuns");
  const [confirming, setConfirming] = React.useState(false);
  const dashboard = useOwnerEvalDashboard(ownerKind, ownerId, 30);
  const start = useStartOwnerRun();

  const confirmed = cases.filter((c) => c.status === "confirmed");
  const passed = confirmed.filter((c) => c.last_result?.status === "passed").length;
  const active = dashboard.data?.runs.some(isActiveRun) ?? false;
  const startError = start.error
    ? activeRunIdOf(start.error)
      ? tr("overview.alreadyRunning")
      : tr("overview.startFailed", { message: start.error instanceof Error ? start.error.message : String(start.error) })
    : null;

  return (
    <div style={s.casesHeader}>
      <h3 style={s.casesTitleInline}>{labels.title}</h3>
      <span style={s.chip(passingTone(passed, confirmed.length))}>{labels.passing(passed, confirmed.length)}</span>
      <span style={s.spacer} />
      {dashboardHref && labels.dashboard && (
        <Link href={dashboardHref} style={s.link}>
          {labels.dashboard}
        </Link>
      )}
      <Button
        kind="primary"
        size="sm"
        icon="Play"
        disabled={active}
        onClick={() => {
          start.reset();
          setConfirming(true);
        }}
      >
        {labels.runAll}
      </Button>
      {confirming && (
        <ConfirmRunDialog
          caseCount={dashboard.data?.confirmed_cases ?? confirmed.length}
          model={dashboard.data?.owner.model ?? ""}
          starting={start.isPending}
          error={startError}
          onConfirm={() => start.mutate({ kind: ownerKind, id: ownerId }, { onSuccess: () => setConfirming(false) })}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
