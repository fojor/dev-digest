"use client";

import { useTranslations } from "next-intl";
import { CircularScore } from "@devdigest/ui";
import type { MultiAgentAgentRun, MultiAgentRunDetail } from "@devdigest/shared";
import { TruncatedName } from "@/components/truncated-name";
import { formatSeconds, formatUsd } from "@/lib/multi-agent";
import { STATUS_COLOR } from "@/app/repos/[repoId]/multi-agent/[runId]/constants";
import { agentLabel, alsoFoundBy, statusKey } from "@/app/repos/[repoId]/multi-agent/[runId]/helpers";
import { s } from "./styles";

/** One agent's column: status, score, time, cost, its findings (plain text) and "View trace" (AC17, AC18, AC23, AC27, AC38). */
export function AgentColumn({
  detail,
  agent,
  onViewTrace,
}: {
  detail: MultiAgentRunDetail;
  agent: MultiAgentAgentRun;
  onViewTrace: (runId: string) => void;
}) {
  const t = useTranslations("multiAgent.results");
  const color = STATUS_COLOR[agent.status];
  return (
    <section style={s.column(color)} aria-label={agentLabel(agent.agent_name, agent.agent_deleted, t("deletedSuffix"))}>
      <div style={s.head}>
        <div style={s.headMain}>
          <div style={s.name}>
            <TruncatedName text={agentLabel(agent.agent_name, agent.agent_deleted, t("deletedSuffix"))} />
          </div>
          <div style={{ ...s.status, color }}>{t(statusKey(agent.status))}</div>
          <div className="mono" style={s.stats}>
            {agent.duration_ms != null && <span>{formatSeconds(agent.duration_ms)}</span>}
            {agent.cost_usd != null && <span>{formatUsd(agent.cost_usd)}</span>}
          </div>
        </div>
        {agent.score != null && <CircularScore score={agent.score} size={40} />}
      </div>

      {agent.status === "failed" && <div style={s.reason}>{agent.error ?? t("failedNoReason")}</div>}

      <ul style={s.list}>
        {agent.findings.map((f) => {
          const others = alsoFoundBy(detail, f.id, t("deletedSuffix"));
          return (
            <li key={f.id} style={s.finding}>
              <div style={s.findingTitle}>{f.title}</div>
              <div className="mono" style={s.findingLoc}>
                {f.file}:{f.start_line}
              </div>
              {others.length > 0 && <div style={s.also}>{t("alsoFoundBy", { names: others.join(", ") })}</div>}
            </li>
          );
        })}
      </ul>

      <div style={s.foot}>
        <button type="button" style={s.traceBtn} onClick={() => onViewTrace(agent.run_id)}>
          {t("viewTrace")}
        </button>
        <span style={s.count}>
          {agent.findings.length > 0 || agent.status === "done"
            ? t("findingsCount", { count: agent.findings.length })
            : ""}
        </span>
      </div>
    </section>
  );
}
