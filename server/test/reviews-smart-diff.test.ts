import { describe, it, expect } from 'vitest';
import { SmartDiff } from '@devdigest/shared';
import { ReviewService } from '../src/modules/reviews/application/service.js';
import { presentSmartDiff } from '../src/modules/reviews/http/presenter.js';
import { PullNotFound } from '../src/modules/_shared/domain/errors.js';
import { DOMAIN_STATUS } from '../src/platform/errors.js';
import type { Review, ReviewFinding } from '../src/modules/reviews/domain/types.js';

const PATHS = ['src/a.ts', 'test/a.test.ts', 'vitest.config.ts', 'README.md', 'pnpm-lock.yaml'];
const files = PATHS.map((path) => ({ path, patch: null, additions: 1, deletions: 1 }));
const finding = (reviewId: string, line: number, over: Partial<ReviewFinding> = {}) =>
  ({ id: `${reviewId}-${line}`, reviewId, file: 'src/a.ts', startLine: line, dismissedAt: null, ...over }) as ReviewFinding;
const row = (id: string, agentId: string, findings: ReviewFinding[]) => ({
  review: { id, agentId } as Review,
  findings,
});

function setup(opts: { pull?: boolean; rows?: ReturnType<typeof row>[] } = {}) {
  let llmCalls = 0;
  const service = new ReviewService({
    repo: {
      getPull: async () => (opts.pull === false ? undefined : { id: 'p1' }),
      getPrFiles: async () => files,
      reviewsForPull: async () => opts.rows ?? [],
    } as never,
    agents: { listEnabled: async () => [], getById: async () => undefined },
    runBus: {} as never,
    openRunLog: () => {
      throw new Error('unused');
    },
    parseDiff: () => {
      throw new Error('unused');
    },
    llmFor: () => {
      llmCalls++;
      return Promise.reject(new Error('LLM must not be called'));
    },
    repoIntel: {} as never,
    git: {} as never,
  });
  return { service, llmCalls: () => llmCalls };
}

describe('ReviewService.smartDiff', () => {
  it('a PR with all 5 roles and no reviews → 5 groups in order, empty finding_lines, valid contract', async () => {
    const { service, llmCalls } = setup();
    const view = await service.smartDiff('w1', 'p1');
    const body = presentSmartDiff(view);
    expect(() => SmartDiff.parse(body)).not.toThrow();
    expect(body.groups.map((g) => g.role)).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    expect(body.groups.flatMap((g) => g.files.flatMap((f) => f.finding_lines))).toEqual([]);
    expect(llmCalls()).toBe(0);
  });

  it('only the newest review per agent contributes lines; dismissed are excluded', async () => {
    const { service } = setup({
      rows: [
        row('r3', 'a1', [finding('r3', 7), finding('r3', 8, { dismissedAt: new Date() })]),
        row('r2', 'a2', [finding('r2', 3)]),
        row('r1', 'a1', [finding('r1', 1)]),
      ],
    });
    const body = presentSmartDiff(await service.smartDiff('w1', 'p1'));
    expect(body.groups[0]!.files[0]!.finding_lines).toEqual([3, 7]);
  });

  it('a missing PR rejects with PullNotFound (404)', async () => {
    const { service } = setup({ pull: false });
    await expect(service.smartDiff('w1', 'p1')).rejects.toBeInstanceOf(PullNotFound);
    expect(DOMAIN_STATUS.pull_not_found).toBe(404);
  });
});
