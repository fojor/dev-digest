import type { OnboardingDiagram } from "@devdigest/shared";

const CODE_CLASS = "code";
const EXTERNAL_CLASS = "external";
const CODE_STYLE = "stroke:#4f8cff,stroke-width:2px";
const EXTERNAL_STYLE = "stroke:#34c759,stroke-width:2px,stroke-dasharray:5 3";

/** Visible label of a component: its grounded path when it has one, else its label. */
function labelOf(c: OnboardingDiagram["components"][number]): string {
  return c.path ?? c.label;
}

/** Make text safe inside a double-quoted mermaid label (no entities, markup or line breaks). */
export function escapeLabel(text: string): string {
  return text
    .replace(/#/g, "#35;")
    .replace(/"/g, "#quot;")
    .replace(/</g, "#lt;")
    .replace(/>/g, "#gt;")
    .replace(/[\r\n]+/g, " ");
}

/**
 * Build the mermaid source from the server-validated diagram. Node ids are generated here
 * (never taken from the model), so no click/href/call directive can be injected.
 */
export function buildMermaid(diagram: OnboardingDiagram): string {
  const nodeId = new Map(diagram.components.map((c, i) => [c.id, `n${i}`]));
  const lines = ["flowchart LR"];
  diagram.components.forEach((c, i) => lines.push(`  n${i}["${escapeLabel(labelOf(c))}"]`));
  for (const e of diagram.connections) {
    const from = nodeId.get(e.from);
    const to = nodeId.get(e.to);
    if (from && to) lines.push(`  ${from} --> ${to}`);
  }
  // Code components (grounded path) get the accent colour; external services a green, dashed
  // border, so colour is never the only cue (NFR8).
  lines.push(`  classDef ${CODE_CLASS} ${CODE_STYLE}`, `  classDef ${EXTERNAL_CLASS} ${EXTERNAL_STYLE}`);
  const ids = (external: boolean) =>
    diagram.components.flatMap((c, i) => ((c.path === null) === external ? [`n${i}`] : []));
  if (ids(false).length > 0) lines.push(`  class ${ids(false).join(",")} ${CODE_CLASS}`);
  if (ids(true).length > 0) lines.push(`  class ${ids(true).join(",")} ${EXTERNAL_CLASS}`);
  return lines.join("\n");
}

/** Text alternative of the diagram: the component list (with each kind) and the `a → b` connections. */
export function diagramText(
  diagram: OnboardingDiagram,
  kinds: { code: string; external: string },
): { components: string; connections: string } {
  const name = new Map(diagram.components.map((c) => [c.id, labelOf(c)]));
  return {
    components: diagram.components.map((c) => `${labelOf(c)} (${c.path === null ? kinds.external : kinds.code})`).join(", "),
    connections: diagram.connections
      .filter((e) => name.has(e.from) && name.has(e.to))
      .map((e) => `${name.get(e.from)} → ${name.get(e.to)}`)
      .join(", "),
  };
}
