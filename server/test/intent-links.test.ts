import { describe, expect, it } from 'vitest';
import { changedSpecDocs } from '../src/modules/intent/domain/links.js';

describe('changedSpecDocs', () => {
  it('picks feature specs and the older specs/ layout', () => {
    expect(
      changedSpecDocs([
        'docs/features/smart-diff/spec.md',
        'docs/features/intent-layer/README.md',
        'specs/login.md',
        'server/src/app.ts',
      ]),
    ).toEqual(['docs/features/smart-diff/spec.md', 'docs/features/intent-layer/README.md', 'specs/login.md']);
  });

  it('ignores the retired docs/plans folder and non-Markdown files under docs/features', () => {
    expect(
      changedSpecDocs(['docs/plans/lab-03.md', 'docs/features/x/tasks.json', 'docs/ONBOARDING.md']),
    ).toEqual([]);
  });
});
