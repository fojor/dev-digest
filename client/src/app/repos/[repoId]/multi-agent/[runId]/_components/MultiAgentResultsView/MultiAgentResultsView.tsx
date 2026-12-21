/* Results of one multi-agent run — /repos/:repoId/multi-agent/:runId. Detail comes from the run query;
   ONE SSE stream keeps it fresh while an agent runs. View mode and tab live in the URL (?view, ?tab). */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import RunTraceDrawer from "@/components/run-trace-drawer";
import { useEvalCaseLinks } from "@/lib/hooks/eval";
import {
  useMultiAgentFindingAction,
  useMultiAgentLiveStatus,
  useMultiAgentRun,
} from "@/lib/hooks/multi-agent";
import { ApiError } from "@/lib/api";
import { AgentColumns } from "../AgentColumns";
import { AgentTabs, type FindingActions } from "../AgentTabs";
import { DisagreementBlock } from "../DisagreementBlock";
import { ResultsHeader } from "../ResultsHeader";
import { StatusAnnouncer } from "../StatusAnnouncer";
import { useNow } from "./hooks/useNow";
import { parseTab, parseView, type ViewMode } from "@/app/repos/[repoId]/multi-agent/[runId]/helpers";
import { s } from "./styles";

export function MultiAgentResultsView() {
  const t = useTranslations("multiAgent");
  const { repoId, runId } = useParams<{ repoId: string; runId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { data: detail, isLoading, isError, error, refetch } = useMultiAgentRun(runId);
  useMultiAgentLiveStatus(runId, detail);
  const action = useMultiAgentFindingAction(runId, detail?.pr_id);
  const [traceRunId, setTraceRunId] = React.useState<string | null>(null);

  const findingIds = React.useMemo(() => (detail?.agents ?? []).flatMap((a) => a.findings.map((f) => f.id)), [detail]);
  const links = useEvalCaseLinks(findingIds);
  const evalLinks = React.useMemo(() => new Map((links.data ?? []).map((l) => [l.finding_id, l])), [links.data]);
  const now = useNow(!!detail?.agents.some((a) => a.status === "running"));

  const crumb = [
    { label: t("results.title"), href: `/repos/${repoId}/multi-agent` },
    { label: detail ? `#${detail.pr_number}` : t("results.crumb"), mono: !!detail },
  ];

  const setParam = (key: string, value: string) => {
    const sp = new URLSearchParams(search.toString());
    sp.set(key, value);
    router.replace(`/repos/${repoId}/multi-agent/${runId}?${sp.toString()}`);
  };

  if (isLoading) {
    return (
      <AppShell crumb={crumb}>
        <div style={s.skeleton}>
          <Skeleton height={28} width={320} />
          <Skeleton height={220} />
        </div>
      </AppShell>
    );
  }

  if (isError || !detail) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState
          fullScreen
          title={t("results.loadErrorTitle")}
          body={error instanceof ApiError ? error.message : undefined}
          onRetry={() => refetch()}
        />
      </AppShell>
    );
  }

  const view = parseView(search.get("view"));
  const tab = parseTab(search.get("tab"), detail.agents);
  const actions: FindingActions = {
    pending: action.isPending,
    evalLinks,
    onAction: (findingId, kind) => action.mutate({ findingId, action: kind }),
  };
  const traceAgent = detail.agents.find((a) => a.run_id === traceRunId);

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        <ResultsHeader
          detail={detail}
          view={view}
          now={now}
          onViewChange={(mode: ViewMode) => setParam("view", mode)}
        />
        {view === "columns" ? (
          <AgentColumns detail={detail} onViewTrace={setTraceRunId} />
        ) : (
          <AgentTabs
            detail={detail}
            tab={tab}
            actions={actions}
            onTabChange={(next) => setParam("tab", next)}
            onViewTrace={setTraceRunId}
          />
        )}
        <DisagreementBlock detail={detail} />
        <StatusAnnouncer agents={detail.agents} />
      </div>

      {traceAgent && (
        <RunTraceDrawer
          runId={traceAgent.run_id}
          prNumber={detail.pr_number}
          agentName={traceAgent.agent_name}
          findings={traceAgent.findings}
          running={traceAgent.status === "running"}
          onClose={() => setTraceRunId(null)}
        />
      )}
    </AppShell>
  );
}
