"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { EvalOwnerKind, EvalRun } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { activeRunIdOf, useOwnerEvalDashboard, useStartOwnerRun } from "@/lib/hooks/eval";
import { configVersionLabel, isActiveRun, NO_VALUE } from "@/lib/eval-format";
import { MetricCards } from "../MetricCards";
import { RegressionBanner } from "../RegressionBanner";
import { TrendChart } from "../TrendChart";
import { RunsTable } from "../RunsTable";
import { CompareModal } from "../CompareModal";
import { PromoteDialog } from "../PromoteDialog";
import { ConfirmRunDialog } from "./ConfirmRunDialog";
import { buildEvalLabels, promotedFrom, type EvalTranslate } from "./labels";
import { s } from "./styles";

const DEFAULT_DAYS = 30;

type Props = {
  ownerKind: EvalOwnerKind;
  ownerId: string;
  /** Rendered at the start of the top row (title, back link, switcher …). */
  header?: React.ReactNode;
  /** Rendered at the end of the top row (e.g. the Evals tab's "View full dashboard →" link). */
  topEnd?: React.ReactNode;
  /** Show the "Run eval" button in the top row (default). The Evals tabs hide it: their cases header has "Run all evals". */
  runButton?: boolean;
  /** Rendered right under the metric cards (the Evals tabs put their case list there, screen 05). */
  afterMetrics?: React.ReactNode;
};

/** Everything eval for one agent or skill: banner, metric cards, trend, runs, compare, promote, run (AC-34–AC-44, AC-60–AC-74). */
export function OwnerEvalOverview({ ownerKind, ownerId, header, topEnd, runButton = true, afterMetrics }: Props) {
  const t = useTranslations("evalRuns");
  const te = useTranslations("eval");
  const [days, setDays] = useState(DEFAULT_DAYS);
  const [confirming, setConfirming] = useState(false);
  const [pair, setPair] = useState<{ base: string; head: string } | null>(null);
  const [promoteRun, setPromoteRun] = useState<EvalRun | null>(null);

  const { data, isError, refetch } = useOwnerEvalDashboard(ownerKind, ownerId, days);
  const start = useStartOwnerRun();

  // The slot (the case list) stays usable while the overview loads or fails.
  if (isError || !data) {
    return (
      <div style={s.root}>
        {isError ? (
          <ErrorState title={t("overview.loadError")} onRetry={() => void refetch()} />
        ) : (
          <div role="status" aria-label={t("overview.loading")}>
            <Skeleton height={160} />
          </div>
        )}
        {afterMetrics}
      </div>
    );
  }

  const labels = buildEvalLabels(te as unknown as EvalTranslate);
  const active = data.runs.find(isActiveRun);
  const versionOf = (runId: string) => {
    const run = data.runs.find((r) => r.id === runId);
    return run ? configVersionLabel(run, data.runs) : NO_VALUE;
  };

  const prefix = ownerKind === "skill" ? "s" : "v";
  const currentLabel = `${prefix}${data.current_config.version}`;
  const from = promotedFrom(data.current_config.note);
  const currentText = from ? t("overview.promotedLabel", { label: currentLabel, from }) : currentLabel;

  const startError = start.error
    ? activeRunIdOf(start.error)
      ? t("overview.alreadyRunning")
      : t("overview.startFailed", { message: start.error instanceof ApiError ? start.error.message : String(start.error) })
    : null;

  const openConfirm = () => {
    start.reset();
    setConfirming(true);
  };
  const confirmRun = () =>
    start.mutate({ kind: ownerKind, id: ownerId }, { onSuccess: () => setConfirming(false) });

  return (
    <div style={s.root}>
      <div style={s.top}>
        {header && <div style={s.grow}>{header}</div>}
        <span style={s.config}>{t("overview.currentConfig", { label: currentText })}</span>
        {active && (
          <span role="status" style={s.muted}>
            {t("overview.runInProgress", { done: active.progress.done, total: active.progress.total })}
          </span>
        )}
        {runButton && (
          <Button kind="primary" size="sm" icon="Play" disabled={!!active} onClick={openConfirm}>
            {t("overview.runEval")}
          </Button>
        )}
        {topEnd}
      </div>

      <RegressionBanner
        regression={data.regression}
        baseVersion={data.regression ? versionOf(data.regression.base_run_id) : NO_VALUE}
        headVersion={data.regression ? versionOf(data.regression.head_run_id) : NO_VALUE}
        labels={labels.banner}
        onCompare={(base, head) => setPair({ base, head })}
      />
      <MetricCards latest={data.latest} deltas={data.deltas} sparkline={data.sparkline} labels={labels.metrics} />
      {afterMetrics}
      <TrendChart
        points={data.trend}
        ownerKind={ownerKind}
        days={days}
        onDaysChange={setDays}
        onRunEval={openConfirm}
        labels={labels.trend}
      />
      <RunsTable runs={data.runs} onCompare={(base, head) => setPair({ base, head })} />

      {/* One dialog at a time: Promote sits on top of Compare and returns to it when closed. */}
      {promoteRun ? (
        <PromoteDialog run={promoteRun} onClose={() => setPromoteRun(null)} />
      ) : (
        pair && (
          <CompareModal
            baseRunId={pair.base}
            headRunId={pair.head}
            currentFingerprint={data.current_config.fingerprint}
            onPromote={setPromoteRun}
            onClose={() => setPair(null)}
          />
        )
      )}
      {confirming && (
        <ConfirmRunDialog
          caseCount={data.confirmed_cases}
          model={data.owner.model}
          starting={start.isPending}
          error={startError}
          onConfirm={confirmRun}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
