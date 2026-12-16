import { MultiAgentResultsView } from "./_components/MultiAgentResultsView";

/* Route: /repos/:repoId/multi-agent/:runId (results of one multi-agent run). Thin route entry — the
   view and its logic live in _components/MultiAgentResultsView. */
export default function MultiAgentResultsPage() {
  return <MultiAgentResultsView />;
}
