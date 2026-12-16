/* /ci-runs — every CI review recorded from GitHub Actions (AC31, AC32, AC39, NFR4–NFR6, NFR12).
   All strings from GitHub (repo, agent name) are rendered as plain text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { CiRunView } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { useCiRuns } from "@/lib/hooks/ci";
import { useAutoSync } from "./hooks/useAutoSync";
import { rowCells, syncNotice } from "./helpers";
import { s } from "./styles";

type Translate = (key: string, values?: Record<string, string | number>) => string;

const COLUMNS = ["repository", "pullRequest", "agent", "verdict", "findings", "cost", "duration", "status"] as const;

function RunRow({ run, t }: { run: CiRunView; t: Translate }) {
  const cells = rowCells(run);
  return (
    <tr>
      <td style={s.td}>{run.repo}</td>
      <td style={s.td} className="tnum">
        #{run.pr_number}
      </td>
      <td style={s.td}>{run.agent_name}</td>
      <td style={s.td}>{cells.verdict ? <span style={s.badge}>{t(`runs.verdict.${cells.verdict}`)}</span> : "—"}</td>
      <td style={s.td} className="tnum">
        {cells.findings}
      </td>
      <td style={s.td} className="tnum">
        {cells.cost}
      </td>
      <td style={s.td} className="tnum">
        {cells.duration}
      </td>
      <td style={s.td}>
        <span style={s.badge}>{t(`runs.runStatus.${run.status}`)}</span>
      </td>
      <td style={s.td}>
        {run.job_url && (
          <a href={run.job_url} target="_blank" rel="noopener noreferrer">
            {t("runs.viewJob")}
          </a>
        )}
      </td>
    </tr>
  );
}

export function CiRunsView() {
  const tr = useTranslations("ci");
  const t = tr as unknown as Translate;
  const runs = useCiRuns();
  const sync = useAutoSync();

  const crumb = [{ label: tr("page.crumb") }];

  if (runs.isError) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState fullScreen title={tr("runs.title")} onRetry={() => void runs.refetch()} />
      </AppShell>
    );
  }

  const items = runs.data?.pages.flatMap((p) => p.items) ?? [];
  const syncState = runs.data?.pages[0]?.sync;
  const notice = syncState?.unreachable ? syncNotice(syncState) : null;

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        <div style={s.head}>
          <div>
            <h1 style={s.title}>{tr("runs.title")}</h1>
            <p style={s.subtitle}>{tr("runs.subtitle")}</p>
          </div>
          <div style={s.actions}>
            <span style={s.muted}>{tr("runs.autoRefresh")}</span>
            <Button kind="secondary" size="sm" icon="RefreshCw" disabled={sync.isPending} onClick={() => sync.mutate({})}>
              {sync.isPending ? tr("runs.refreshing") : tr("runs.refresh")}
            </Button>
          </div>
        </div>

        {notice && (
          <p role="status" style={s.notice}>
            {t(notice.key, {
              reason: t(`runs.syncFailed.${notice.reasonKey}`),
              ...(notice.time ? { time: notice.time } : {}),
            })}
          </p>
        )}

        {runs.isLoading ? (
          <div role="status">
            <Skeleton height={160} />
          </div>
        ) : items.length === 0 ? (
          <div style={s.empty}>
            <h2 style={s.emptyTitle}>{tr("runs.emptyTitle")}</h2>
            <p style={s.muted}>{tr("runs.emptyBody")}</p>
          </div>
        ) : (
          <>
            <div style={s.scroll}>
              <table style={s.table}>
                <caption style={{ position: "absolute", left: -9999 }}>{tr("runs.table.caption")}</caption>
                <thead>
                  <tr>
                    {COLUMNS.map((c) => (
                      <th key={c} scope="col" style={s.th}>
                        {t(`runs.table.${c}`)}
                      </th>
                    ))}
                    <th scope="col" style={s.th}>
                      <span style={{ position: "absolute", left: -9999 }}>{tr("runs.viewJob")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((run) => (
                    <RunRow key={run.id} run={run} t={t} />
                  ))}
                </tbody>
              </table>
            </div>
            {runs.hasNextPage && (
              <div style={s.more}>
                <Button kind="secondary" size="sm" disabled={runs.isFetchingNextPage} onClick={() => void runs.fetchNextPage()}>
                  {tr("runs.loadMore")}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
