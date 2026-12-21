import type { EvalCaseLink, FindingActionKind } from "@devdigest/shared";

/** What an expanded finding card needs to accept / dismiss / turn into an eval case. */
export interface FindingActions {
  pending: boolean;
  evalLinks: ReadonlyMap<string, EvalCaseLink>;
  onAction: (findingId: string, action: FindingActionKind) => void;
}
