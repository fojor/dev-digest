import type { BriefTrigger, PrBrief } from "@devdigest/shared";

/** Where the PR Brief block is in its life (drives which parts the summary block shows). */
export type BriefStatus =
  | "loading"
  | "empty"
  | "first_generating"
  | "ready"
  | "regenerating"
  | "auto_regenerating";

/** Everything the PR Brief block needs, derived from the brief query and the generate mutation. */
export interface BriefView {
  status: BriefStatus;
  /** The block may be shown: decided once per mount from the first successful post-mount result (AC37, AC41). */
  visible: boolean;
  /** The stored brief, kept while a newer one is generated. */
  brief: PrBrief | null;
  /** Current head commit of the PR. */
  headSha: string;
  /** The stored brief is for another commit and nothing is running (AC34). */
  outdated: boolean;
  /** `brief.errors.*` key of the failure to show (null while running or when nothing failed). */
  failureKey: string | null;
  /** A generation is in flight, started by the user or automatically. */
  busy: boolean;
  trigger: BriefTrigger | null;
  /** Start (or restart) a generation by the user's click. */
  generate: () => void;
}
