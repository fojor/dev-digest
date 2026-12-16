import type { AgentCiView, CiRunsPage } from '@devdigest/shared';
import { CiAgentNotFound } from '../domain/errors.js';
import type {
  CiAgentSource,
  CiInstallationsRepository,
  CiRunsRepository,
} from '../domain/ports.js';
import { activeCount, displayState } from '../domain/states.js';
import { mostActionableFailure, parseSyncFailure } from '../domain/sync-failure.js';
import { toInstallationView, toRunView } from './views.js';

export interface CiQueryDeps {
  installs: CiInstallationsRepository;
  runs: CiRunsRepository;
  agents: CiAgentSource;
}

const RECENT_RUNS = 20;

export class CiQueryService {
  constructor(private readonly deps: CiQueryDeps) {}

  /** The agent's CI tab: installations with display states and its 20 latest runs (AC17, AC33, AC38). */
  async agentView(workspaceId: string, agentId: string): Promise<AgentCiView> {
    const agent = await this.deps.agents.get(workspaceId, agentId);
    if (!agent) throw new CiAgentNotFound();
    const [installs, recent] = await Promise.all([
      this.deps.installs.listForAgent(workspaceId, agentId),
      this.deps.runs.listRecentForAgent(workspaceId, agentId, RECENT_RUNS),
    ]);
    const lastRuns = await this.deps.runs.lastForInstallations(installs.map((i) => i.id));
    const replacerIds = installs.flatMap((i) => (i.replacedByAgentId ? [i.replacedByAgentId] : []));
    const names = replacerIds.length
      ? await this.deps.agents.names(workspaceId, replacerIds)
      : new Map<string, string>();
    const current = { version: agent.version, ciFailOn: agent.ciFailOn };
    return {
      agent: { id: agent.id, name: agent.name, version: agent.version, ci_fail_on: agent.ciFailOn },
      active_count: activeCount(installs.map((i) => displayState(i, current))),
      installations: installs.map((i) =>
        toInstallationView(
          i,
          current,
          i.replacedByAgentId ? (names.get(i.replacedByAgentId) ?? null) : null,
          lastRuns.get(i.id) ?? null,
        ),
      ),
      recent_runs: recent.map(toRunView),
    };
  }

  /** The CI Runs page (AC31, NFR6) with the sync-failure notice and its reason (NFR12). */
  async runsPage(workspaceId: string, cursor: string | null, limit = 50): Promise<CiRunsPage> {
    const [page, installs] = await Promise.all([
      this.deps.runs.listPage(workspaceId, cursor, limit),
      this.deps.installs.listForWorkspace(workspaceId),
    ]);
    const failure = mostActionableFailure(installs.map((i) => parseSyncFailure(i.lastSyncError)));
    const synced = installs.flatMap((i) => (i.lastSyncedAt ? [i.lastSyncedAt.getTime()] : []));
    const exported = installs.map((i) => i.exportedAt.getTime());
    // First run: no sync ever succeeded, so the earliest export time is the "up to" bound.
    const upTo = synced.length ? Math.max(...synced) : exported.length ? Math.min(...exported) : null;
    return {
      items: page.items.map(toRunView),
      next_cursor: page.nextCursor,
      sync: { unreachable: failure !== null, failure, up_to: upTo === null ? null : new Date(upTo).toISOString() },
    };
  }
}
