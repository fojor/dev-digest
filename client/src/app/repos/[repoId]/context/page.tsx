import { ProjectContextView } from "./_components/ProjectContextView";

/* Route: /repos/:repoId/context — Project Context. Thin entry; the view and its
   logic live in _components/ProjectContextView. */
export default function ProjectContextPage() {
  return <ProjectContextView />;
}
