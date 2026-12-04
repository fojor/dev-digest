import type { GlobProblem } from './types.js';

/** Why a root pattern is unusable, or null when it is fine. */
export function validateGlob(p: string): GlobProblem | null {
  if (p.trim() === '') return 'empty';
  if (p.startsWith('/')) return 'absolute';
  if (/[\0\n\r\\]/.test(p)) return 'invalid_char';
  if (p.split('/').some((seg) => seg === '..')) return 'parent_segment';
  let brace = 0;
  let bracket = false;
  for (const ch of p) {
    if (bracket) {
      if (ch === ']') bracket = false;
      continue;
    }
    if (ch === '[') bracket = true;
    else if (ch === '{') brace++;
    else if (ch === '}') {
      brace--;
      if (brace < 0) return 'unbalanced';
    }
  }
  if (bracket || brace !== 0) return 'unbalanced';
  return null;
}

const escapeRe = (c: string): string => c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/**
 * Compile a glob into a matcher over POSIX relative paths. `**` + `/` = zero or
 * more folders; `*` and `?` never cross `/` but do match dots (hidden folders);
 * `[…]` is a character class (`[!…]` negates); `{a,b}` is alternation.
 * The pattern must already pass `validateGlob`.
 */
export function compileGlob(p: string): (path: string) => boolean {
  let re = '';
  let braceDepth = 0;
  for (let i = 0; i < p.length; i++) {
    const ch = p[i]!;
    if (ch === '*') {
      if (p[i + 1] === '*') {
        if (p[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (ch === '?') {
      re += '[^/]';
    } else if (ch === '[') {
      const end = p.indexOf(']', i + 1);
      let body = p.slice(i + 1, end);
      let neg = false;
      if (body.startsWith('!') || body.startsWith('^')) {
        neg = true;
        body = body.slice(1);
      }
      re += `[${neg ? '^' : ''}${body.replace(/[\\\]^]/g, '\\$&')}]`;
      i = end;
    } else if (ch === '{') {
      braceDepth++;
      re += '(?:';
    } else if (ch === '}') {
      braceDepth--;
      re += ')';
    } else if (ch === ',' && braceDepth > 0) {
      re += '|';
    } else {
      re += escapeRe(ch);
    }
  }
  const rx = new RegExp(`^${re}$`);
  return (path) => rx.test(path);
}
