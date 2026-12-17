import type { MultiAgentRunDetail } from "@devdigest/shared";
import { AgentColumn } from "./_components/AgentColumn";

const ROW: React.CSSProperties = { display: "flex", gap: 16, overflowX: "auto", paddingBottom: 8, alignItems: "stretch" };

/** Columns mode: one column per agent run, scrolling horizontally when they do not fit (AC27, AC39). */
export function AgentColumns({
  detail,
  onViewTrace,
}: {
  detail: MultiAgentRunDetail;
  onViewTrace: (runId: string) => void;
}) {
  return (
    <div style={ROW} data-testid="agent-columns">
      {detail.agents.map((a) => (
        <AgentColumn key={a.run_id} detail={detail} agent={a} onViewTrace={onViewTrace} />
      ))}
    </div>
  );
}
