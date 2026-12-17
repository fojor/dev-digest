import type { CiInstallationView, CiRejectionReason, CiRunView } from "@devdigest/shared";
import { agoParts } from "@/lib/relative-time";
import type { WizardInitial } from "./_components/ExportWizard";

export interface StateLabel {
  /** Key under `ciTab.state.*`. */
  key: "prOpen" | "prClosed" | "manual" | "active" | "outdated" | "replaced";
  values: Record<string, string | number>;
}

/** i18n key + values of an installation's state text (AC17, AC34, AC36, AC42). */
export function stateLabel(inst: CiInstallationView): StateLabel {
  switch (inst.state) {
    case "pr_open":
      return { key: "prOpen", values: {} };
    case "pr_closed":
      return { key: "prClosed", values: {} };
    case "manual":
      return { key: "manual", values: {} };
    case "active":
      return { key: "active", values: {} };
    case "outdated":
      return { key: "outdated", values: { exported: inst.exported_version, current: inst.current_version } };
    case "replaced":
      return { key: "replaced", values: { agent: inst.replaced_by_agent_name ?? "" } };
  }
}

export type StateTone = "ok" | "warn" | "muted";

export function stateTone(state: CiInstallationView["state"]): StateTone {
  if (state === "active") return "ok";
  if (state === "pr_closed" || state === "replaced") return "muted";
  return "warn";
}

const REJECTION_KEYS: Record<CiRejectionReason, string> = {
  format: "format",
  too_large: "tooLarge",
  repository_mismatch: "repositoryMismatch",
  pr_mismatch: "prMismatch",
  commit_mismatch: "commitMismatch",
  agent_mismatch: "agentMismatch",
};

/** Key under `ciTab.rejection.*` (AC29). */
export const rejectionKey = (reason: CiRejectionReason): string => REJECTION_KEYS[reason];

/** The installation the header "Update CI config" opens: the first outdated one, else the first (AC37). */
export function pickUpdateTarget(list: readonly CiInstallationView[]): CiInstallationView | undefined {
  return list.find((i) => i.state === "outdated") ?? list[0];
}

/** Wizard prefill from an installation's stored choices (AC37). */
export function toWizardInitial(inst: CiInstallationView): WizardInitial {
  return {
    repoId: inst.repo_id,
    triggers: inst.choices.triggers,
    postAs: inst.choices.post_as,
    installMethod: inst.choices.install_method,
    workflowOverride: inst.choices.workflow_override,
  };
}

const VERDICT_KEYS = { APPROVE: "approve", REQUEST_CHANGES: "requestChanges", COMMENT: "comment" } as const;

/** Key under `runs.verdict.*`, or null when the run has no verdict. */
export const verdictKey = (v: CiRunView["verdict"]) => (v ? VERDICT_KEYS[v] : null);

/** "4m ago" parts for an ISO time. */
export const ago = agoParts;
