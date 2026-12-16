"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { MultiAgentAgentRun, MultiAgentAgentStatus } from "@devdigest/shared";
import { statusKey } from "@/app/repos/[repoId]/multi-agent/[runId]/helpers";
import { changedStatuses, statusSnapshot } from "./helpers";

const HIDDEN: React.CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
};

/** Visually hidden live region: "<agent>: <status>" whenever an agent's status changes; focus never moves (NFR6). */
export function StatusAnnouncer({ agents }: { agents: ReadonlyArray<MultiAgentAgentRun> }) {
  const t = useTranslations("multiAgent.results");
  const previous = React.useRef<Map<string, MultiAgentAgentStatus> | null>(null);
  const [message, setMessage] = React.useState("");

  // Announcing is a side effect on assistive tech (an external system), so it lives in an effect.
  React.useEffect(() => {
    const changes = changedStatuses(previous.current, agents);
    previous.current = statusSnapshot(agents);
    if (changes.length > 0) {
      setMessage(changes.map((c) => t("announce", { agent: c.agent, status: t(statusKey(c.status)) })).join(". "));
    }
  }, [agents, t]);

  return (
    <div role="status" aria-live="polite" style={HIDDEN}>
      {message}
    </div>
  );
}
