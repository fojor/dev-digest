"use client";

import type React from "react";
import type { FindingRecord } from "@devdigest/shared";
import { FindingCard } from "@/components/finding-card";
import type { FindingActions } from "../../types";

/** The shared FindingCard wired to the results-page actions. No `repoFullName`, so no link is built from a model-supplied path (UT3). */
export function AgentFindingCard({
  finding,
  agentId,
  actions,
  extra,
  defaultExpanded,
}: {
  finding: FindingRecord;
  agentId: string | null;
  actions: FindingActions;
  extra?: React.ReactNode;
  defaultExpanded?: boolean;
}) {
  return (
    <FindingCard
      f={finding}
      agentId={agentId}
      defaultExpanded={defaultExpanded}
      pending={actions.pending}
      evalLink={actions.evalLinks.get(finding.id)}
      extra={extra}
      onAction={(action) => actions.onAction(finding.id, action)}
    />
  );
}
