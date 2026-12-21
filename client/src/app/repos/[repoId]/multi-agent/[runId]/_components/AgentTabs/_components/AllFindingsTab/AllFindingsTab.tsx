"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { MultiAgentRunDetail } from "@devdigest/shared";
import { agentLabel, issueEntries } from "@/app/repos/[repoId]/multi-agent/[runId]/helpers";
import type { FindingActions } from "../../types";
import { AgentFindingCard } from "../AgentFindingCard";
import { s } from "./styles";

/** "All findings": one row per issue naming every agent that flagged it; each name opens that agent's unchanged original (AC21, AC33). */
export function AllFindingsTab({ detail, actions }: { detail: MultiAgentRunDetail; actions: FindingActions }) {
  const t = useTranslations("multiAgent");
  const entries = React.useMemo(() => issueEntries(detail), [detail]);
  const [open, setOpen] = React.useState<ReadonlySet<string>>(new Set());
  const toggleOpen = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  if (entries.length === 0) return <p style={s.empty}>{t("results.noFindings")}</p>;

  return (
    <ul style={s.list}>
      {entries.map(({ issue, originals }) => (
        <li key={issue.key} style={s.row}>
          <div style={s.head}>
            <span style={s.sev}>{t(`severity.${issue.severity}`)}</span>
            <span style={s.title}>{issue.title}</span>
            <span className="mono" style={s.loc}>
              {t("disagree.location", { file: issue.file, line: issue.line })}
            </span>
          </div>
          <div style={s.agents}>
            <span style={s.foundBy}>{t("results.foundBy")}</span>
            {originals.map(({ run, finding }) => {
              const key = `${issue.key}:${finding.id}`;
              return (
                <button
                  key={key}
                  type="button"
                  aria-expanded={open.has(key)}
                  style={s.agentBtn(open.has(key))}
                  onClick={() => toggleOpen(key)}
                >
                  {agentLabel(run.agent_name, run.agent_deleted, t("results.deletedSuffix"))}
                </button>
              );
            })}
          </div>
          {originals
            .filter(({ finding }) => open.has(`${issue.key}:${finding.id}`))
            .map(({ run, finding }) => (
              <AgentFindingCard
                key={finding.id}
                finding={finding}
                agentId={run.agent_id}
                actions={actions}
                defaultExpanded
              />
            ))}
        </li>
      ))}
    </ul>
  );
}
