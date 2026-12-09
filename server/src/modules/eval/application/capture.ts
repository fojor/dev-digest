/** Hard cap of a frozen case diff (NFR Size cap). */
export const MAX_DIFF_BYTES = 200 * 1024;

const HEADER = /^diff --git a\/(.+?) b\/(.+)$/;

/** New-side path of a `diff --git` header line, or undefined when the line is not a header. */
function newPathOf(headerLine: string): string | undefined {
  return HEADER.exec(headerLine)?.[2];
}

/** Split a unified diff into `diff --git` sections (text before the first header is dropped). */
function sections(diffRaw: string): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  let current: { path: string; lines: string[] } | undefined;
  const flush = (): void => {
    if (current) out.push({ path: current.path, text: current.lines.join('\n') });
  };
  for (const line of diffRaw.split('\n')) {
    const path = line.startsWith('diff --git ') ? newPathOf(line) : undefined;
    if (path !== undefined) {
      flush();
      current = { path, lines: [line] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  flush();
  return out;
}

/**
 * Keep only the file sections whose new-side path is in `files` (AC-4). Pure string work:
 * the frozen text is a verbatim copy of the original sections.
 */
export function restrictDiff(diffRaw: string, files: readonly string[]): string {
  const wanted = new Set(files);
  const kept = sections(diffRaw).filter((s) => wanted.has(s.path));
  if (kept.length === 0) return '';
  const text = kept.map((s) => s.text).join('\n');
  return text.endsWith('\n') ? text : `${text}\n`;
}

/** New-side paths present in a diff text, in order. */
export function diffFilePaths(diffRaw: string): string[] {
  return sections(diffRaw).map((s) => s.path);
}

export function diffByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Case name from a finding title: lowercase words joined by `-`, at most 80 chars. */
export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return slug || 'eval-case';
}
