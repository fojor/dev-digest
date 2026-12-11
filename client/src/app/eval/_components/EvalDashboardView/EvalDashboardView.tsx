/* /eval — Eval Dashboard: agent and skill cards, recent runs, "Run all agents" (AC-24, AC-42, AC-43, AC-80). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Icon, ProgressBar, Skeleton } from "@devdigest/ui";
import type { EvalOwnerCard, EvalRun } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { Sparkline } from "@/components/eval/Sparkline";
import { ApiError } from "@/lib/api";
import { useEvalWorkspace, useRunAllAgents } from "@/lib/hooks/eval";
import { configVersionLabel, formatMetric } from "@/lib/eval-format";
import { s } from "./styles";

const RECENT_RUNS = 20;

const ranAt = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(0, 16).replace("T", " ");
};

type Translate = (key: string, values?: Record<string, string | number>) => string;

function Metric({ label, value, color }: { label: string; value: number | null | undefined; color: string }) {
  return (
    <span style={s.metric}>
      <span style={s.metricLabel}>{label}</span>
      <span className="tnum" style={{ ...s.metricValue, color }}>
        {formatMetric(value)}
      </span>
    </span>
  );
}

/** Bar + percentage cell of the recent-runs table (screen 02). */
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

function OwnerCard({ card, t }: { card: EvalOwnerCard; t: Translate }) {
  const last = card.last_run;
  const done = card.last_completed;
  const href = `/eval/${card.owner_kind === "skill" ? "skills" : "agents"}/${card.owner_id}`;
  const m = last?.metrics;
  return (
    <li>
      <Link href={href} style={s.card} aria-label={t("card.open", { name: card.name })}>
        <span style={s.iconTile} aria-hidden>
          {card.owner_kind === "skill" ? <Icon.Sparkles size={16} /> : <Icon.Cpu size={16} />}
        </span>
        <div style={s.cardMain}>
          <div style={s.cardName}>
            <span>{card.name}</span>
            <span className="mono" style={s.model}>
              {card.model}
            </span>
          </div>
          <div style={s.muted}>
            {last
              ? t("card.lastRun", {
                  version: configVersionLabel(last),
                  time: ranAt(last.started_at),
                  passed: m ? m.cases_passed : "—",
                  total: m ? m.cases_total : "—",
                })
              : t("card.neverRun")}
          </div>
        </div>
        <Sparkline
          values={card.sparkline.map((p) => p.recall)}
          label={t("card.sparkline", { name: card.name })}
          w={84}
          h={26}
        />
        <Metric label={t("card.recall")} value={done?.metrics?.recall} color="var(--accent)" />
        <Metric label={t("card.precision")} value={done?.metrics?.precision} color="var(--ok)" />
        <Metric label={t("card.citation")} value={done?.metrics?.grounding_pass_rate} color="var(--warn, #f59e0b)" />
        <Icon.ChevronRight size={16} aria-hidden />
      </Link>
    </li>
  );
}

function RecentRuns({ runs, t }: { runs: readonly EvalRun[]; t: Translate }) {
  if (runs.length === 0) return <p style={s.muted}>{t("emptyRuns")}</p>;
  return (
    <div style={s.scroll}>
      <table style={s.table}>
        <caption style={{ position: "absolute", left: -9999 }}>{t("table.caption")}</caption>
        <thead>
          <tr>
            {(["owner", "ranAt", "version", "status", "recall", "precision", "citation", "passed"] as const).map((c) => (
              <th key={c} scope="col" style={s.th}>
                {t(`table.${c}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {runs.slice(0, RECENT_RUNS).map((r) => (
            <tr key={r.id}>
              <td style={s.td}>
                {r.owner_name}
                {r.owner_kind === "skill" && <span style={s.tag}>{t("table.skillLabel")}</span>}
              </td>
              <td style={s.td} className="tnum">
                {ranAt(r.started_at)}
              </td>
              <td style={{ ...s.td, ...s.version }}>{configVersionLabel(r)}</td>
              <td style={s.td}>{t(`status.${r.status}`)}</td>
              <td style={s.td}>
                <MetricBar value={r.metrics?.recall} color="var(--accent)" />
              </td>
              <td style={s.td}>
                <MetricBar value={r.metrics?.precision} color="var(--ok)" />
              </td>
              <td style={s.td}>
                <MetricBar value={r.metrics?.grounding_pass_rate} color="var(--warn, #f59e0b)" />
              </td>
              <td style={s.td} className="tnum">
                {r.metrics ? `${r.metrics.cases_passed}/${r.metrics.cases_total}` : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EvalDashboardView() {
  const tr = useTranslations("evalDashboard");
  const t = tr as unknown as Translate;
  const { data, isError, refetch } = useEvalWorkspace();
  const runAll = useRunAllAgents();

  const crumb = [{ label: tr("crumb.lab") }, { label: tr("crumb.dashboard") }];

  if (isError) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState fullScreen title={tr("loadError")} onRetry={() => void refetch()} />
      </AppShell>
    );
  }

  const result = runAll.data;
  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        <div style={s.head}>
          <div>
            <h1 style={s.title}>{tr("title")}</h1>
            <p style={s.subtitle}>{tr("subtitle")}</p>
          </div>
          <Button kind="primary" size="sm" icon="Play" disabled={runAll.isPending} onClick={() => runAll.mutate()}>
            {runAll.isPending ? tr("runAllRunning") : tr("runAll")}
          </Button>
        </div>

        {runAll.isError && (
          <p role="alert" style={s.error}>
            {tr("runAllFailed", { message: runAll.error instanceof ApiError ? runAll.error.message : String(runAll.error) })}
          </p>
        )}
        {result && (
          <div role="status" style={s.summary}>
            <span>{tr("runAllSummary", { started: result.started.length, skipped: result.skipped.length })}</span>
            {result.skipped.map((k) => (
              <span key={k.agent_id}>{tr("skipped", { name: k.agent_name, reason: t(`skipReason.${k.reason}`) })}</span>
            ))}
          </div>
        )}

        {!data ? (
          <div role="status" aria-label={tr("loading")}>
            <Skeleton height={160} />
          </div>
        ) : (
          <>
            <h2 style={s.section}>
              <Icon.Cpu size={14} aria-hidden />
              {tr("agentsSection")}
            </h2>
            {data.agents.length === 0 ? (
              <p style={s.muted}>{tr("emptyAgents")}</p>
            ) : (
              <ul style={s.list}>
                {data.agents.map((c) => (
                  <OwnerCard key={c.owner_id} card={c} t={t} />
                ))}
              </ul>
            )}

            <h2 style={s.section}>
              <Icon.Sparkles size={14} aria-hidden />
              {tr("skillsSection")}
            </h2>
            {data.skills.length === 0 ? (
              <p style={s.muted}>{tr("emptySkills")}</p>
            ) : (
              <ul style={s.list}>
                {data.skills.map((c) => (
                  <OwnerCard key={c.owner_id} card={c} t={t} />
                ))}
              </ul>
            )}

            <h2 style={s.section}>
              <Icon.History size={14} aria-hidden />
              {tr("recentRuns")}
            </h2>
            <RecentRuns runs={data.recent_runs} t={t} />
          </>
        )}
      </div>
    </AppShell>
  );
}
