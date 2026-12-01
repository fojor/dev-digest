import { PullNotFound } from '../../_shared/domain/errors.js';
import type { ReviewsRepository } from '../domain/ports.js';
import { buildSmartDiff, latestFindingsPerAgent } from '../domain/smart-diff/policies.js';
import type { SmartDiffView } from '../domain/smart-diff/types.js';

export type SmartDiffDeps = Pick<ReviewsRepository, 'getPull' | 'getPrFiles' | 'reviewsForPull'>;

/** Role groups of a PR's files + finding lines of the latest review per agent. No model call. */
export async function smartDiffForPull(
  repo: SmartDiffDeps,
  workspaceId: string,
  prId: string,
): Promise<SmartDiffView> {
  const pull = await repo.getPull(workspaceId, prId);
  if (!pull) throw new PullNotFound();
  const [files, rows] = await Promise.all([repo.getPrFiles(prId), repo.reviewsForPull(prId)]);
  return buildSmartDiff(files, latestFindingsPerAgent(rows));
}
