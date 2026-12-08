import { BOUNDS } from './policies.js';
import { normalizeCommandText, type NormalizedDraft, type RawDiagram, type RawItem } from './normalize.js';
import { normalizeRepoPath, resolvePath } from './paths.js';
import type { Command, Diagram, FileItem, RepoTree, TourSections } from './types.js';

export interface GroundingContext {
  tree: RepoTree;
  /** Contents of the files read for this generation, by repo-relative path. */
  sources: ReadonlyMap<string, string>;
}

export interface GroundingResult {
  sections: TourSections;
  removed: { paths: number; commands: number };
}

const CODE_SPAN = /`([^`\n]+)`/g;

function looksLikePath(span: string): boolean {
  if (/\s/.test(span)) return false;
  return span.includes('/') || /\.[A-Za-z0-9]{1,8}$/.test(span) || /[*?]/.test(span);
}

/** Path-like code spans stay code only when they resolve at the commit; the rest lose their backticks. */
function groundParagraph(text: string, tree: RepoTree, removed: { paths: number }): string {
  return text.replace(CODE_SPAN, (whole, span: string) => {
    if (!looksLikePath(span)) return whole;
    if (resolvePath(tree, span) !== null) return whole;
    removed.paths++;
    return span;
  });
}

const basename = (p: string) => p.slice(p.lastIndexOf('/') + 1);

function groundDiagram(raw: RawDiagram | null, tree: RepoTree, removed: { paths: number }): Diagram | null {
  if (!raw) return null;
  const kept: { old: number; label: string; path: string | null }[] = [];
  raw.components.forEach((c, old) => {
    if (c.label.includes('/')) {
      const p = normalizeRepoPath(c.label);
      const kind = p === null ? null : resolvePath(tree, p);
      if (p !== null && (kind === 'file' || kind === 'dir')) kept.push({ old, label: basename(p), path: p });
      else removed.paths++;
      return;
    }
    let path: string | null = null;
    if (c.path !== null) {
      const p = normalizeRepoPath(c.path);
      const kind = p === null ? null : resolvePath(tree, p);
      if (p !== null && (kind === 'file' || kind === 'dir')) path = p;
      else removed.paths++;
    }
    kept.push({ old, label: c.label, path });
  });
  const idOf = new Map<number, string>();
  kept.forEach((k, i) => idOf.set(k.old, `c${i}`));
  const seen = new Set<string>();
  const connections: Diagram['connections'] = [];
  for (const e of raw.connections) {
    const from = idOf.get(e.from);
    const to = idOf.get(e.to);
    if (from === undefined || to === undefined || from === to) continue;
    const key = `${from}>${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    connections.push({ from, to });
  }
  const { min, max } = BOUNDS.components;
  if (kept.length < min || kept.length > max || connections.length === 0) return null;
  return {
    components: kept.map((k, i) => ({ id: `c${i}`, label: k.label, path: k.path })),
    connections,
  };
}

function groundItems(
  raw: RawItem[],
  tree: RepoTree,
  bounds: { min: number; max: number },
  removed: { paths: number },
): FileItem[] {
  const out: FileItem[] = [];
  const seen = new Set<string>();
  for (const it of raw) {
    const p = normalizeRepoPath(it.path);
    const kind = p === null ? null : resolvePath(tree, p);
    if (p === null || (kind !== 'file' && kind !== 'dir')) {
      removed.paths++;
      continue;
    }
    if (seen.has(p)) continue;
    seen.add(p);
    out.push({ path: p, kind, reason: it.reason });
  }
  const cut = out.slice(0, bounds.max);
  return cut.length < bounds.min ? [] : cut;
}

const collapse = (s: string) => s.replace(/\s+/g, ' ');

/** A command stays only if its text appears in the named source file read for this generation. */
function groundCommands(
  raw: { command: string; source: string }[],
  sources: ReadonlyMap<string, string>,
  removed: { commands: number },
): Command[] {
  const out: Command[] = [];
  const seen = new Set<string>();
  for (const c of raw) {
    const source = normalizeRepoPath(c.source);
    const content = source === null ? undefined : sources.get(source);
    const command = normalizeCommandText(c.command);
    if (source === null || content === undefined || command === '' || !collapse(content).includes(command)) {
      removed.commands++;
      continue;
    }
    if (seen.has(command)) continue;
    seen.add(command);
    out.push({ command, source });
  }
  return out.slice(0, BOUNDS.commands.max);
}

/** Check every path and command of the draft against the tree and the files read at the tour's commit. */
export function groundSections(draft: NormalizedDraft, ctx: GroundingContext): GroundingResult {
  const removedPaths = { paths: 0 };
  const removedCommands = { commands: 0 };
  const { tree, sources } = ctx;

  const architecture: TourSections['architecture'] = draft.architecture.usable
    ? {
        status: 'ok',
        paragraphs: draft.architecture.value.paragraphs
          .map((p) => groundParagraph(p, tree, removedPaths))
          .slice(0, BOUNDS.paragraphs.max),
        diagram: groundDiagram(draft.architecture.value.diagram, tree, removedPaths),
      }
    : { status: 'failed' };
  const criticalPaths: TourSections['criticalPaths'] = draft.criticalPaths.usable
    ? { status: 'ok', items: groundItems(draft.criticalPaths.value, tree, BOUNDS.critical, removedPaths) }
    : { status: 'failed' };
  const runLocally: TourSections['runLocally'] = draft.runLocally.usable
    ? { status: 'ok', items: groundCommands(draft.runLocally.value, sources, removedCommands) }
    : { status: 'failed' };
  const readingPath: TourSections['readingPath'] = draft.readingPath.usable
    ? { status: 'ok', items: groundItems(draft.readingPath.value, tree, BOUNDS.reading, removedPaths) }
    : { status: 'failed' };

  return {
    sections: { architecture, criticalPaths, runLocally, readingPath },
    removed: { paths: removedPaths.paths, commands: removedCommands.commands },
  };
}
