import type { AgentForExport, CiFile, CiFileSet, ManifestInput } from './types.js';

const encoder = new TextEncoder();

export const AGENTS_DIR = '.devdigest/agents/';
export const SKILLS_DIR = '.devdigest/skills/';
export const MEMORY_PATH = '.devdigest/memory.jsonl';
export const RUNNER_PATH = '.devdigest/runner/index.js';

export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return slug || 'item';
}

/** Slugs for a list of names; a repeated slug gets `-2`, `-3`, … */
export function uniqueSlugs(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const base = slugify(name);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  });
}

/** AC6 field set. `skillSlugs` are the slugs of the skill files in the same export. */
export function buildManifestInput(
  agent: AgentForExport,
  openrouterId: string,
  skillSlugs: string[],
): ManifestInput {
  return {
    name: agent.name,
    version: agent.version,
    provider: 'openrouter',
    model: openrouterId,
    system_prompt: agent.systemPrompt,
    skills: skillSlugs,
    strategy: agent.strategy,
    ci_fail_on: agent.ciFailOn,
  };
}

export interface BuildFileSetInput {
  agentSlug: string;
  manifestText: string;
  skills: { slug: string; body: string }[];
  runner: { bytes: Uint8Array; version: string };
  workflowText: string;
  workflowPath: string;
}

function textFile(path: string, kind: CiFile['kind'], text: string, editable = false): CiFile {
  return { path, kind, editable, bytes: encoder.encode(text), text, runnerVersion: null };
}

/** Exactly the AC4 files, in order; only the workflow is editable (AC5). */
export function buildFileSet(input: BuildFileSetInput): CiFileSet {
  const files: CiFile[] = [
    textFile(`${AGENTS_DIR}${input.agentSlug}.yaml`, 'manifest', input.manifestText),
    ...input.skills.map((s) => textFile(`${SKILLS_DIR}${s.slug}.md`, 'skill', s.body)),
    textFile(MEMORY_PATH, 'memory', ''),
    {
      path: RUNNER_PATH,
      kind: 'runner',
      editable: false,
      bytes: input.runner.bytes,
      text: null,
      runnerVersion: input.runner.version,
    },
    textFile(input.workflowPath, 'workflow', input.workflowText, true),
  ];
  return { files };
}

/**
 * Agent/skill files on the default branch that the new export does not write —
 * they belong to a replaced agent (or a renamed skill) and are deleted (AC42).
 */
export function replacedPaths(defaultBranchPaths: string[], fileSet: CiFileSet): string[] {
  const written = new Set(fileSet.files.map((f) => f.path));
  return defaultBranchPaths.filter(
    (p) => (p.startsWith(AGENTS_DIR) || p.startsWith(SKILLS_DIR)) && !written.has(p),
  );
}
