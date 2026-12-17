import type { CiPullState } from './ports.js';
import type { CiFailOn, DisplayState, Installation, StoredState, WorkflowRun } from './types.js';

/** AC36: an active installation is outdated while its exported version or Fail CI on differs. */
export function displayState(
  inst: Pick<Installation, 'state' | 'exportedVersion' | 'exportedFailOn'>,
  agent: { version: number; ciFailOn: CiFailOn },
): DisplayState {
  if (inst.state === 'active' && (inst.exportedVersion !== agent.version || inst.exportedFailOn !== agent.ciFailOn)) {
    return 'outdated';
  }
  return inst.state;
}

/** AC33: "Active in N repos" counts active and outdated. */
export function activeCount(states: DisplayState[]): number {
  return states.filter((s) => s === 'active' || s === 'outdated').length;
}

/** AC34: what the export PR's GitHub state does to a `pr_open` installation; null = no change. */
export function onPrState(
  state: StoredState,
  pr: CiPullState,
  now: Date,
): { state: StoredState; activatedAt: Date | null } | null {
  if (state !== 'pr_open') return null;
  if (pr === 'merged') return { state: 'active', activatedAt: now };
  if (pr === 'closed') return { state: 'pr_closed', activatedAt: null };
  return null;
}

const LIVE: StoredState[] = ['pr_open', 'active', 'manual'];
const sameRepo = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** AC42: installations of other agents on the same repo that an activation replaces. */
export function replacedBy(
  installs: Installation[],
  activated: { agentId: string; repo: string },
): Installation[] {
  return installs.filter(
    (i) => i.agentId !== activated.agentId && sameRepo(i.repo, activated.repo) && LIVE.includes(i.state),
  );
}

/** AC42: another agent's live installation on the repo, if any. */
export function otherAgent(installs: Installation[], agentId: string, repo: string): Installation | null {
  return installs.find((i) => i.agentId !== agentId && sameRepo(i.repo, repo) && LIVE.includes(i.state)) ?? null;
}

export type RunClass = 'parse' | 'too_large' | 'failed' | 'cancelled' | 'skip';

/**
 * What to do with a completed run given the result-file read:
 * a file → parse it; no file and a failed/cancelled run → list it (AC39);
 * no file and success (fork skip, not installed) → ignore.
 */
export function classifyRun(run: Pick<WorkflowRun, 'conclusion'>, artifact: 'ok' | 'missing' | 'too_large'): RunClass {
  if (artifact === 'ok') return 'parse';
  if (artifact === 'too_large') return 'too_large';
  if (run.conclusion === 'cancelled') return 'cancelled';
  if (run.conclusion === 'failure' || run.conclusion === 'timed_out' || run.conclusion === 'startup_failure') {
    return 'failed';
  }
  return 'skip';
}
