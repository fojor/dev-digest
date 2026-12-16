/* Pure rules of the status announcer (no React). */
import type { MultiAgentAgentRun, MultiAgentAgentStatus } from "@devdigest/shared";

export interface StatusChange {
  runId: string;
  agent: string;
  status: MultiAgentAgentStatus;
}

/** Statuses by agent run id — the state kept between renders. */
export function statusSnapshot(agents: ReadonlyArray<MultiAgentAgentRun>): Map<string, MultiAgentAgentStatus> {
  return new Map(agents.map((a) => [a.run_id, a.status]));
}

/** Agents whose status differs from `prev`; nothing on the first render (`prev` null), nothing when unchanged (NFR6). */
export function changedStatuses(
  prev: ReadonlyMap<string, MultiAgentAgentStatus> | null,
  agents: ReadonlyArray<MultiAgentAgentRun>,
): StatusChange[] {
  if (!prev) return [];
  return agents
    .filter((a) => prev.get(a.run_id) !== a.status)
    .map((a) => ({ runId: a.run_id, agent: a.agent_name, status: a.status }));
}
