import { OwnerDashboardView } from "../../_components/OwnerDashboardView";

/* Route: /eval/agents/:id — eval results of one agent. Thin route entry; the view reads the id. */
export default function AgentEvalPage() {
  return <OwnerDashboardView ownerKind="agent" />;
}
