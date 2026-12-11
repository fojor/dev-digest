"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Checkbox, Icon, ProgressBar, type IconName } from "@devdigest/ui";
import type { EvalRun, EvalRunStatus } from "@devdigest/shared";
import { configVersionLabel, datasetLabel, formatEvalCost, formatMetric, NO_VALUE } from "@/lib/eval-format";
import { canCompare, formatDuration, formatRanAt, orderForCompare, runModel, toggleId } from "./helpers";
import { s } from "./styles";

const STATUS_ICON: Record<EvalRunStatus, IconName> = {
  queued: "Clock",
  running: "RefreshCw",
  completed: "CheckCircle",
  failed: "XCircle",
};

const STATUS_COLOR: Record<EvalRunStatus, string> = {
  queued: "var(--text-muted)",
  running: "var(--accent)",
  completed: "var(--ok)",
  failed: "var(--crit)",
};

type Props = {
  /** Runs of one owner, newest first. */
  runs: readonly EvalRun[];
  onCompare: (baseRunId: string, headRunId: string) => void;
};

function StatusCell({ run, label, progress }: { run: EvalRun; label: string; progress: string | null }) {
  const I = Icon[STATUS_ICON[run.status]];
  return (
    <span style={{ ...s.status, color: STATUS_COLOR[run.status] }} title={run.error ?? undefined}>
      <I size={14} aria-hidden />
      <span>{label}</span>
      {progress && <span style={s.muted}>{progress}</span>}
    </span>
  );
}

function MetricBar({ value, color }: { value: number | null | undefined; color: string }) {
  return (
    <span style={s.bar}>
      {value != null && (
        <span style={s.barTrack} aria-hidden>
          <ProgressBar value={value * 100} color={color} height={5} />
        </span>
      )}
      <span className="tnum">{formatMetric(value)}</span>
    </span>
  );
}

/** Eval runs, newest first, with selection for "Compare" (AC-34, AC-39, AC-44, AC-52). */
export function RunsTable({ runs, onCompare }: Props) {
  const t = useTranslations("evalRuns");
  const [ids, setIds] = useState<string[]>([]);
  // Selection is derived from the current list so a run that left the window drops out.
  const selected = runs.filter((r) => ids.includes(r.id));
  const comparable = canCompare(selected);

  const compare = () => {
    if (!comparable) return;
    const [base, head] = orderForCompare(selected[0]!, selected[1]!);
    onCompare(base.id, head.id);
  };

  // Screen 03: "RECENT RUNS · N selected" on the left, Compare on the right.
  const title = (
    <h3 style={s.title}>
      <Icon.History size={14} aria-hidden />
      {t("table.title")}
    </h3>
  );

  if (runs.length === 0) {
    return (
      <div style={s.wrap}>
        <div style={s.toolbar}>{title}</div>
        <p style={s.muted}>{t("table.empty")}</p>
      </div>
    );
  }

  return (
    <div style={s.wrap}>
      <div style={s.toolbar}>
        {title}
        {selected.length > 0 ? (
          <span style={s.muted}>{t("table.selected", { count: selected.length })}</span>
        ) : (
          <span style={s.muted}>{t("table.compareHint")}</span>
        )}
        <span style={s.spacer} />
        <Button kind="primary" size="sm" disabled={!comparable} onClick={compare}>
          {t("table.compare")}
        </Button>
      </div>
      <div style={s.scroll}>
        <table style={s.table}>
          <caption style={s.srOnly}>{t("table.caption")}</caption>
          <thead>
            <tr>
              <th style={s.th} scope="col">
                <span style={s.srOnly}>{t("table.col.select")}</span>
              </th>
              {(
                ["status", "ranAt", "duration", "model", "config", "dataset", "recall", "precision", "grounding", "invalid", "passed", "errored", "cost"] as const
              ).map((col) => (
                <th key={col} style={s.th} scope="col">
                  {t(`table.col.${col}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => {
              const m = run.metrics;
              const time = formatRanAt(run.started_at);
              const single = run.scope === "single_case";
              const active = run.status === "queued" || run.status === "running";
              return (
                <tr key={run.id}>
                  <td style={s.td}>
                    {!single && (
                      <Checkbox
                        checked={ids.includes(run.id)}
                        onChange={() => setIds((cur) => toggleId(cur, run.id))}
                        label={<span style={s.srOnly}>{t("table.selectRun", { time })}</span>}
                      />
                    )}
                  </td>
                  <td style={s.td}>
                    <StatusCell
                      run={run}
                      label={t(`status.${run.status}`)}
                      progress={active ? t("table.progress", { done: run.progress.done, total: run.progress.total }) : null}
                    />
                  </td>
                  <td style={s.td} className="tnum">
                    {single ? <span style={s.singleCase}>{t("table.singleCase", { name: run.case_name ?? NO_VALUE })}</span> : null}
                    {single && <br />}
                    {time}
                  </td>
                  <td style={s.td} className="tnum">
                    {formatDuration(run.duration_ms)}
                  </td>
                  <td style={s.td}>{runModel(run)}</td>
                  <td style={{ ...s.td, ...s.version }}>{configVersionLabel(run, runs)}</td>
                  <td style={s.td}>{datasetLabel(run.dataset.version, run.dataset.case_count)}</td>
                  <td style={s.td}>
                    <MetricBar value={m?.recall} color="var(--accent)" />
                  </td>
                  <td style={s.td}>
                    <MetricBar value={m?.precision} color="var(--ok)" />
                  </td>
                  <td style={s.td}>
                    <MetricBar value={m?.grounding_pass_rate} color="var(--warn, #f59e0b)" />
                  </td>
                  <td style={s.td} className="tnum">
                    {m ? m.invalid_citations : NO_VALUE}
                  </td>
                  <td style={s.td} className="tnum">
                    {m ? `${m.cases_passed}/${m.cases_total}` : NO_VALUE}
                  </td>
                  <td style={s.td} className="tnum">
                    {m ? m.cases_errored : NO_VALUE}
                  </td>
                  <td style={s.td} className="tnum">
                    {formatEvalCost(run.cost_usd, run.cost_partial)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
