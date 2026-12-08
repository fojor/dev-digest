import { containsSecret } from '../../_shared/domain/secret-patterns.js';
import { BOUNDS } from './policies.js';

/** A section the model produced in a usable shape, or one that must be marked failed. */
export type Usable<T> = { usable: true; value: T } | { usable: false };

export interface RawItem {
  path: string;
  reason: string;
}
export interface RawCommand {
  command: string;
  source: string;
}
export interface RawDiagram {
  components: { label: string; path: string | null }[];
  /** Indexes into `components`. */
  connections: { from: number; to: number }[];
}
export interface NormalizedDraft {
  architecture: Usable<{ paragraphs: string[]; diagram: RawDiagram | null }>;
  criticalPaths: Usable<RawItem[]>;
  runLocally: Usable<RawCommand[]>;
  readingPath: Usable<RawItem[]>;
}

const CONTROL = /[\u0000-\u001f\u007f]/g;
const MAX_PARAGRAPH = 1200;
const MAX_REASON = 300;
const MAX_COMMAND = 300;
const MAX_PATH = 300;
export const MAX_LABEL = 40;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Inert text: no control chars, no HTML tags, links and images reduced to their text, whitespace collapsed. */
export function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/!?\[([^\]]*)\]\((?:[^()]|\([^)]*\))*\)/g, '$1')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(CONTROL, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

const cleanPath = (raw: unknown): string => {
  if (typeof raw !== 'string') return '';
  return raw.replace(CONTROL, '').trim().slice(0, MAX_PATH);
};

function normalizeArchitecture(raw: unknown): Usable<{ paragraphs: string[]; diagram: RawDiagram | null }> {
  if (!isRecord(raw) || !Array.isArray(raw.paragraphs)) return { usable: false };
  const paragraphs = raw.paragraphs
    .map((p) => cleanText(p, MAX_PARAGRAPH))
    .filter((p) => p !== '' && !containsSecret(p))
    .slice(0, BOUNDS.paragraphs.max);
  if (paragraphs.length === 0) return { usable: false };
  return { usable: true, value: { paragraphs, diagram: normalizeDiagram(raw.diagram) } };
}

export function normalizeDiagram(raw: unknown): RawDiagram | null {
  if (!isRecord(raw) || !Array.isArray(raw.components) || !Array.isArray(raw.connections)) return null;
  if (raw.components.length < BOUNDS.components.min || raw.components.length > BOUNDS.components.max) return null;
  const components: RawDiagram['components'] = [];
  for (const c of raw.components) {
    const label = cleanText(isRecord(c) ? c.label : c, MAX_LABEL);
    if (label === '' || containsSecret(label)) return null;
    const path = isRecord(c) && typeof c.path === 'string' && c.path.trim() !== '' ? cleanPath(c.path) : null;
    components.push({ label, path });
  }
  const resolve = (ref: unknown): number => {
    if (typeof ref === 'number' && Number.isInteger(ref)) return ref >= 0 && ref < components.length ? ref : -1;
    if (typeof ref === 'string') {
      const label = cleanText(ref, MAX_LABEL);
      return components.findIndex((c) => c.label === label);
    }
    return -1;
  };
  const seen = new Set<string>();
  const connections: RawDiagram['connections'] = [];
  for (const e of raw.connections) {
    if (!isRecord(e)) continue;
    const from = resolve(e.from);
    const to = resolve(e.to);
    if (from < 0 || to < 0 || from === to) continue;
    const key = `${from}>${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    connections.push({ from, to });
  }
  return connections.length === 0 ? null : { components, connections };
}

function normalizeItems(raw: unknown): Usable<RawItem[]> {
  if (!Array.isArray(raw)) return { usable: false };
  const items: RawItem[] = [];
  for (const it of raw) {
    if (!isRecord(it)) continue;
    const path = cleanPath(it.path);
    const reason = cleanText(it.reason, MAX_REASON);
    if (path === '' || reason === '' || containsSecret(path) || containsSecret(reason)) continue;
    items.push({ path, reason });
  }
  return { usable: true, value: items };
}

export function normalizeCommandText(raw: string): string {
  return raw.trim().replace(/^\$\s+/, '').replace(/\s+/g, ' ');
}

function normalizeCommands(raw: unknown): Usable<RawCommand[]> {
  if (!Array.isArray(raw)) return { usable: false };
  const items: RawCommand[] = [];
  for (const it of raw) {
    if (!isRecord(it) || typeof it.command !== 'string') continue;
    const command = normalizeCommandText(it.command.replace(CONTROL, ' ')).slice(0, MAX_COMMAND);
    const source = cleanPath(it.source);
    if (command === '' || source === '' || containsSecret(command)) continue;
    items.push({ command, source });
  }
  return { usable: true, value: items };
}

/** Parse each of the four sections on its own from the loose model answer. */
export function normalizeDraft(raw: unknown): NormalizedDraft {
  const r = isRecord(raw) ? raw : {};
  return {
    architecture: normalizeArchitecture(r.architecture),
    criticalPaths: normalizeItems(r.critical_paths),
    runLocally: normalizeCommands(r.run_locally),
    readingPath: normalizeItems(r.reading_path),
  };
}
