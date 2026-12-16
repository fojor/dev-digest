import type { CiInstallRequest, CiPostAs, CiTargetCheck, CiTrigger } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import {
  DEFAULT_INSTALL_METHOD,
  DEFAULT_POST_AS,
  DEFAULT_TRIGGERS,
  INSTALL_REASON_KEYS,
  STEP_CONFIGURE,
  STEP_INSTALL,
  STEP_PREVIEW,
  STEP_TARGET,
  TRIGGER_VALUES,
} from "./constants";
import type { ConfigureChange, WizardInitial, WizardState } from "./types";

export function initialState(initial?: WizardInitial): WizardState {
  return {
    step: STEP_TARGET,
    repoId: initial?.repoId ?? null,
    confirmReplace: false,
    triggers: initial ? [...initial.triggers] : [...DEFAULT_TRIGGERS],
    postAs: initial?.postAs ?? DEFAULT_POST_AS,
    installMethod: initial?.installMethod ?? DEFAULT_INSTALL_METHOD,
    workflowText: initial?.workflowOverride ?? null,
    pendingChange: null,
  };
}

/** Toggle a trigger, keeping the canonical display order. */
export function toggleTrigger(list: readonly CiTrigger[], trigger: CiTrigger): CiTrigger[] {
  const next = list.includes(trigger) ? list.filter((t) => t !== trigger) : [...list, trigger];
  return TRIGGER_VALUES.filter((t) => next.includes(t));
}

/** Apply a Configure change to the choices (pure). */
export function applyChange(
  choices: { triggers: CiTrigger[]; postAs: CiPostAs },
  change: ConfigureChange
): { triggers: CiTrigger[]; postAs: CiPostAs } {
  return change.kind === "trigger"
    ? { ...choices, triggers: toggleTrigger(choices.triggers, change.trigger) }
    : { ...choices, postAs: change.value };
}

/** A Configure change while the workflow is hand-edited needs the user's confirmation (AC11). */
export function changeNeedsConfirm(state: Pick<WizardState, "workflowText">): boolean {
  return state.workflowText !== null;
}

export interface ContinueContext {
  target: CiTargetCheck | undefined;
  previewReady: boolean;
  workflowErrors: number;
  workflowPending: boolean;
}

/** Whether Continue is enabled on a step (AC3, AC7, AC9, AC41, AC42). */
export function canContinue(state: WizardState, ctx: ContinueContext): boolean {
  switch (state.step) {
    case STEP_TARGET:
      return (
        state.repoId !== null &&
        ctx.target !== undefined &&
        ctx.target.model.openrouter_id !== null &&
        (ctx.target.other_agent === null || state.confirmReplace)
      );
    case STEP_PREVIEW:
      return ctx.previewReady && !ctx.workflowPending && ctx.workflowErrors === 0;
    case STEP_CONFIGURE:
      return state.triggers.length >= 1;
    default:
      return false;
  }
}

export const isLastStep = (step: number) => step === STEP_INSTALL;

/** Request body of install / zip. The workflow is sent only when the user edited it. */
export function buildInstallRequest(state: WizardState): CiInstallRequest | null {
  if (!state.repoId) return null;
  return {
    repo_id: state.repoId,
    triggers: state.triggers,
    post_as: state.postAs,
    ...(state.workflowText !== null ? { workflow: state.workflowText } : {}),
    confirm_replace: state.confirmReplace,
  };
}

/** `exportWizard.installReason.*` key for a failed install; `unknown` when the error has no known reason. */
export function installReasonKey(error: unknown): string {
  if (error instanceof ApiError && error.code === "ci_install_failed") {
    const reason = (error.details as { reason?: string } | undefined)?.reason;
    if (reason && reason in INSTALL_REASON_KEYS) return INSTALL_REASON_KEYS[reason as keyof typeof INSTALL_REASON_KEYS];
  }
  return "unknown";
}

/** True when the failure is a GitHub-side install failure (the zip is then the offered way out, AC15). */
export const isInstallFailure = (error: unknown): boolean =>
  error instanceof ApiError && error.code === "ci_install_failed";

/** Human-readable size: "1.2 MB". */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Save a blob through a temporary object-URL link (AC16). */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
