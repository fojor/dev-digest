import { ConfigureRunView } from "./_components/ConfigureRunView";

/* Route: /repos/:repoId/multi-agent (configure a multi-agent review). Thin route entry — the view and
   its logic live in _components/ConfigureRunView. */
export default function MultiAgentConfigurePage() {
  return <ConfigureRunView />;
}
