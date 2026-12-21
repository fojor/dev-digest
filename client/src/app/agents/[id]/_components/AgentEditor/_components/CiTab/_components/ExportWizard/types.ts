import type { CiInstallMethod, CiPostAs, CiTrigger } from "@devdigest/shared";

/** What the wizard opens with: a repo and the choices of an earlier export ("Update CI config", AC37). */
export interface WizardInitial {
  repoId: string;
  triggers: CiTrigger[];
  postAs: CiPostAs;
  installMethod: CiInstallMethod;
  /** Manually edited workflow text of the earlier export, if any. */
  workflowOverride: string | null;
}

/** Wizard state. `workflowText` holds the user's edit; it is null while the generated text is used. */
export interface WizardState {
  step: number;
  repoId: string | null;
  confirmReplace: boolean;
  triggers: CiTrigger[];
  postAs: CiPostAs;
  installMethod: CiInstallMethod;
  workflowText: string | null;
  /** A Configure change waiting for the "replace your manual edits" answer (AC11). */
  pendingChange: ConfigureChange | null;
}

export type ConfigureChange =
  | { kind: "trigger"; trigger: CiTrigger }
  | { kind: "post_as"; value: CiPostAs };
