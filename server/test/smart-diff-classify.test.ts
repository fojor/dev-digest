import { describe, it, expect } from 'vitest';
import { classifyFile } from '../src/modules/reviews/domain/smart-diff/classify.js';
import type { SmartDiffRole } from '@devdigest/shared';

const table: [string, SmartDiffRole][] = [
  // pinned cases
  ['__tests__/__snapshots__/x.snap', 'boilerplate'],
  ['.claude/skills/security/SKILL.md', 'wiring'],
  ['e2e/README.md', 'tests'],
  // boilerplate
  ['pnpm-lock.yaml', 'boilerplate'],
  ['client/package-lock.json', 'boilerplate'],
  ['yarn.lock', 'boilerplate'],
  ['Cargo.lock', 'boilerplate'],
  ['dist/a.js', 'boilerplate'],
  ['x.min.js', 'boilerplate'],
  ['a.generated.ts', 'boilerplate'],
  // tests
  ['server/test/a.test.ts', 'tests'],
  ['x.it.test.ts', 'tests'],
  ['a.spec.tsx', 'tests'],
  ['src/__tests__/a.ts', 'tests'],
  ['e2e/specs/x.json', 'tests'],
  // wiring
  ['src/index.ts', 'wiring'],
  ['src/index.js', 'wiring'],
  ['vitest.config.ts', 'wiring'],
  ['tsconfig.build.json', 'wiring'],
  ['.env.example', 'wiring'],
  ['docker-compose.yml', 'wiring'],
  ['docker-compose.prod.yaml', 'wiring'],
  ['.github/workflows/ci.yml', 'wiring'],
  // docs
  ['docs/adr/1.md', 'docs'],
  ['README.md', 'docs'],
  ['client/README.md', 'docs'],
  ['CHANGELOG.md', 'docs'],
  ['LICENSE', 'docs'],
  // core
  ['src/config.ts', 'core'],
  ['server/src/app.ts', 'core'],
  // precedence: tests beat docs
  ['__tests__/x.md', 'tests'],
  // leading ./ is stripped
  ['./src/a.ts', 'core'],
  // root-only anchoring
  ['client/dist/app.js', 'core'],
  ['server/src/build/compile.ts', 'core'],
];

describe('classifyFile', () => {
  it.each(table)('%s → %s', (path, role) => {
    expect(classifyFile(path)).toBe(role);
  });
});
