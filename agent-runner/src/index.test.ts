import { describe, it, expect, vi } from 'vitest';
import { resolvePostAs, main } from './index.js';

describe('DEVDIGEST_POST_AS (AC8)', () => {
  it('accepts the three options and defaults to github_review when unset', () => {
    expect(resolvePostAs('github_review')).toBe('github_review');
    expect(resolvePostAs('pr_comment')).toBe('pr_comment');
    expect(resolvePostAs('none')).toBe('none');
    expect(resolvePostAs(undefined)).toBe('github_review');
    expect(resolvePostAs('')).toBe('github_review');
  });

  it('rejects an unknown value instead of defaulting', () => {
    expect(resolvePostAs('shout')).toBeNull();
  });

  it('main() exits 1 for an unknown value', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const code = await main({ DEVDIGEST_POST_AS: 'shout' } as NodeJS.ProcessEnv);
    expect(code).toBe(1);
    expect(err).toHaveBeenCalledWith(expect.stringContaining('DEVDIGEST_POST_AS'));
    err.mockRestore();
  });
});
