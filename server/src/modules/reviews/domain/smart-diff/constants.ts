import type { SmartDiffRole } from '@devdigest/shared';

/**
 * Classification rules, in PRECEDENCE order: the first rule with a matching
 * pattern wins; `core` is the fallback. Globs are plain RegExp literals
 * (no glob library in the domain ring). Semantics:
 *   - a pattern anchored with `^` matches from the repo root only;
 *   - `(^|/)` matches at any depth;
 *   - basename patterns match the last path segment at any depth.
 */
export const CLASSIFICATION_RULES: readonly {
  role: Exclude<SmartDiffRole, 'core'>;
  patterns: readonly RegExp[];
}[] = [
  {
    role: 'boilerplate',
    patterns: [
      /(^|\/)[^/]*\.lock$/, // *.lock (Cargo.lock, yarn.lock, …)
      /(^|\/)pnpm-lock\.yaml$/, // pnpm-lock.yaml
      /(^|\/)package-lock\.json$/, // package-lock.json
      /^dist\//, // dist/** (root only)
      /^build\//, // build/** (root only)
      /(^|\/)__snapshots__\//, // **/__snapshots__/**
      /\.snap$/, // *.snap
      /\.generated\./, // *.generated.*
      /\.min\.js$/, // *.min.js
    ],
  },
  {
    role: 'tests',
    patterns: [
      /\.(test|spec)\.tsx?$/, // *.test.ts, *.spec.tsx, *.it.test.ts
      /(^|\/)(test|tests|__tests__)\//, // **/test/**, **/tests/**, **/__tests__/**
      /^e2e\//, // e2e/** (root only)
    ],
  },
  {
    role: 'wiring',
    patterns: [
      /(^|\/)index\.[jt]s$/, // index.ts, index.js
      /(^|\/)[^/]+\.config\.[^/]+$/, // *.config.*
      /(^|\/)tsconfig[^/]*\.json$/, // tsconfig*.json
      /(^|\/)\.eslintrc[^/]*$/, // .eslintrc*
      /(^|\/)\.env[^/]*$/, // .env*
      /(^|\/)docker-compose[^/]*\.ya?ml$/, // docker-compose*.yml|yaml
      /^\.github\//, // .github/** (root only)
      /^\.claude\//, // .claude/** (root only)
    ],
  },
  {
    role: 'docs',
    patterns: [
      /\.md$/i, // *.md (case-insensitive)
      /^docs\//, // docs/** (root only)
      /(^|\/)README[^/]*$/i, // README*
      /(^|\/)CHANGELOG[^/]*$/i, // CHANGELOG*
      /(^|\/)LICENSE[^/]*$/i, // LICENSE*
    ],
  },
];

export const FALLBACK_ROLE: SmartDiffRole = 'core';

/** Display order of groups (differs from the precedence order above). */
export const GROUP_ORDER: readonly SmartDiffRole[] = ['core', 'tests', 'wiring', 'docs', 'boilerplate'];
