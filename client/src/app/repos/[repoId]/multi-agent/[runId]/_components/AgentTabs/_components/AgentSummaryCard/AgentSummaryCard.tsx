"use client";

import { useTranslations } from "next-intl";
import { CircularScore } from "@devdigest/ui";
import type { MultiAgentAgentRun } from "@devdigest/shared";
import { TruncatedName } from "@/components/truncated-name";
import { formatSeconds, formatUsd } from "@/lib/multi-agent";
import { STATUS_COLOR } from "@/app/repos/[repoId]/multi-agent/[runId]/constants";
import { agentLabel, statusKey } from "@/app/repos/[repoId]/multi-agent/[runId]/helpers";
import { s } from "./styles";

/** Top of an agent tab: score, summary, status, time, cost and "View trace" (AC17, AC18, AC28). */
export function AgentSummaryCard({
  agent,
  onViewTrace,
}: {
  agent: MultiAgentAgentRun;
  onViewTrace: (runId: string) => void;
}) {
  const t = useTranslations("multiAgent.results");
  const color = STATUS_COLOR[agent.status];
  return (
    <div style={s.card(color)}>
      {agent.score != null && <CircularScore score={agent.score} size={52} />}
      <div style={s.main}>
        <div style={s.name}>
          <TruncatedName text={agentLabel(agent.agent_name, agent.agent_deleted, t("deletedSuffix"))} />
        </div>
        <div style={{ ...s.status, color }}>{t(statusKey(agent.status))}</div>
        <p style={s.summary}>
          {agent.status === "failed" ? (agent.error ?? t("failedNoReason")) : (agent.summary ?? t("noSummary"))}
        </p>
      </div>
      <div style={s.side}>
        <button type="button" style={s.traceBtn} onClick={() => onViewTrace(agent.run_id)}>
          {t("viewTrace")}
        </button>
        <span className="mono" style={s.stat}>
          {agent.duration_ms != null ? formatSeconds(agent.duration_ms) : ""}
        </span>
        <span className="mono" style={s.stat}>
          {agent.cost_usd != null ? formatUsd(agent.cost_usd) : ""}
        </span>
      </div>
    </div>
  );
}
