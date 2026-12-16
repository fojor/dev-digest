"use client";

import { useTranslations } from "next-intl";
import { Tabs } from "@devdigest/ui";
import type { MultiAgentRunDetail } from "@devdigest/shared";
import { agentLabel, alsoFoundBy } from "@/app/repos/[repoId]/multi-agent/[runId]/helpers";
import type { FindingActions } from "./types";
import { AgentFindingCard } from "./_components/AgentFindingCard";
import { AgentSummaryCard } from "./_components/AgentSummaryCard";
import { AllFindingsTab } from "./_components/AllFindingsTab";

/** Tabs mode: "All findings" first, then one tab per agent "name score" (AC28, AC29, AC33, AC34). */
export function AgentTabs({
  detail,
  tab,
  actions,
  onTabChange,
  onViewTrace,
}: {
  detail: MultiAgentRunDetail;
  /** `all` or an agent run id. */
  tab: string;
  actions: FindingActions;
  onTabChange: (tab: string) => void;
  onViewTrace: (runId: string) => void;
}) {
  const t = useTranslations("multiAgent.results");
  const tabs = [
    { key: "all", label: t("allFindings") },
    ...detail.agents.map((a) => ({
      key: a.run_id,
      label: `${agentLabel(a.agent_name, a.agent_deleted, t("deletedSuffix"))}${a.score != null ? ` ${a.score}` : ""}`,
    })),
  ];
  const agent = detail.agents.find((a) => a.run_id === tab);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Tabs tabs={tabs} value={agent ? tab : "all"} onChange={onTabChange} pad="0" />
      {agent ? (
        <>
          <AgentSummaryCard agent={agent} onViewTrace={onViewTrace} />
          {agent.findings.map((f) => {
            const others = alsoFoundBy(detail, f.id, t("deletedSuffix"));
            return (
              <AgentFindingCard
                key={f.id}
                finding={f}
                agentId={agent.agent_id}
                actions={actions}
                extra={
                  others.length > 0 ? (
                    <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      {t("alsoFoundBy", { names: others.join(", ") })}
                    </span>
                  ) : undefined
                }
              />
            );
          })}
        </>
      ) : (
        <AllFindingsTab detail={detail} actions={actions} />
      )}
    </div>
  );
}
