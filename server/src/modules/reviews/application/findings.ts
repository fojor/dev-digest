import type { FindingActionKind } from '@devdigest/shared';
import { FindingNotFound, InvalidFindingAction } from '../domain/errors.js';
import type { ReviewsRepository } from '../domain/ports.js';
import { groupFindings, groupSiblings } from '../domain/multi-agent/policies.js';
import { findingRowToDto, type ReviewDtoFinding } from './helpers.js';

/**
 * Finding actions available in the starter: accept / dismiss. These decisions
 * are the dataset later milestones build on (eval cases from accept/dismiss, the
 * `learn → memory` action, etc.).
 */
export async function actOnFinding(
  repo: ReviewsRepository,
  workspaceId: string,
  findingId: string,
  action: FindingActionKind,
): Promise<{ finding: ReviewDtoFinding }> {
  const ctx = await repo.findingContext(findingId);
  if (!ctx || ctx.pull.workspaceId !== workspaceId) {
    throw new FindingNotFound();
  }

  if (action !== 'accept' && action !== 'dismiss') throw new InvalidFindingAction(action);

  // A finding of a multi-agent run carries its decision to the findings the other
  // agents reported for the same issue (the grouping is recomputed from saved rows).
  const siblings = await groupSiblingIds(repo, ctx.review.id, findingId);
  const at = new Date();
  if (siblings.length > 0) {
    const ids = [findingId, ...siblings];
    if (action === 'accept') await repo.setFindingsAccepted(ids, at);
    else await repo.setFindingsDismissed(ids, at);
    const row = await repo.findingContext(findingId);
    return { finding: findingRowToDto(row!.finding) };
  }

  const row =
    action === 'accept' ? await repo.setFindingAccepted(findingId, at) : await repo.setFindingDismissed(findingId, at);
  return { finding: findingRowToDto(row!) };
}

async function groupSiblingIds(repo: ReviewsRepository, reviewId: string, findingId: string): Promise<string[]> {
  const multiAgentRunId = await repo.multiAgentRunIdForReview(reviewId);
  if (!multiAgentRunId) return [];
  const members = await repo.multiAgentMembers(multiAgentRunId);
  return groupSiblings(groupFindings(members), findingId);
}
