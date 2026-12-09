import { OwnerDashboardView } from "../../_components/OwnerDashboardView";

/* Route: /eval/skills/:id — eval results of one skill. Thin route entry; the view reads the id. */
export default function SkillEvalPage() {
  return <OwnerDashboardView ownerKind="skill" />;
}
