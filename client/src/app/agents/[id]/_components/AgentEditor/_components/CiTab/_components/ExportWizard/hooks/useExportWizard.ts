"use client";

import React from "react";
import { useRepos } from "@/lib/hooks/core";
import { useCiInstall, useCiPreview, useCiTarget, useCiWorkflowCheck, useCiZip } from "@/lib/hooks/ci";
import { STEPS, STEP_INSTALL, STEP_PREVIEW, WORKFLOW_CHECK_DEBOUNCE_MS } from "../constants";
import {
  applyChange,
  buildInstallRequest,
  canContinue,
  changeNeedsConfirm,
  downloadBlob,
  initialState,
} from "../helpers";
import type { ConfigureChange, WizardInitial, WizardState } from "../types";
import type { CiInstallMethod } from "@devdigest/shared";

type Action =
  | { type: "step"; step: number }
  | { type: "repo"; repoId: string }
  | { type: "confirmReplace"; value: boolean }
  | { type: "installMethod"; value: CiInstallMethod }
  | { type: "editWorkflow"; text: string }
  | { type: "change"; change: ConfigureChange }
  | { type: "confirmChange" }
  | { type: "cancelChange" };

function reducer(state: WizardState, action: Action): WizardState {
  switch (action.type) {
    case "step":
      return { ...state, step: Math.min(Math.max(action.step, 0), STEPS.length - 1) };
    case "repo":
      return { ...state, repoId: action.repoId, confirmReplace: false };
    case "confirmReplace":
      return { ...state, confirmReplace: action.value };
    case "installMethod":
      return { ...state, installMethod: action.value };
    case "editWorkflow":
      return { ...state, workflowText: action.text };
    case "change":
      // A change while the workflow is hand-edited waits for the user's answer (AC11).
      return changeNeedsConfirm(state)
        ? { ...state, pendingChange: action.change }
        : { ...state, ...applyChange(state, action.change) };
    case "confirmChange":
      return state.pendingChange
        ? { ...state, ...applyChange(state, state.pendingChange), pendingChange: null, workflowText: null }
        : state;
    case "cancelChange":
      return { ...state, pendingChange: null };
  }
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

/** State + data of the Export-to-CI wizard: the reducer, the target / preview / workflow-check queries and install. */
export function useExportWizard(agentId: string, initial?: WizardInitial) {
  const [state, dispatch] = React.useReducer(reducer, initial, initialState);
  const repos = useRepos();
  const target = useCiTarget(agentId, state.repoId);

  const previewReq =
    state.step >= STEP_PREVIEW && state.repoId
      ? { repo_id: state.repoId, triggers: state.triggers, post_as: state.postAs }
      : null;
  const preview = useCiPreview(agentId, previewReq);

  const debouncedText = useDebounced(state.workflowText, WORKFLOW_CHECK_DEBOUNCE_MS);
  const check = useCiWorkflowCheck(debouncedText);
  const edited = state.workflowText !== null;
  const workflowPending = edited && (debouncedText !== state.workflowText || check.isFetching || !check.data);
  const workflowErrors = edited ? (check.data?.errors ?? []) : [];
  const workflowWarnings = edited ? (check.data?.warnings ?? []) : [];

  const install = useCiInstall(agentId);
  const zip = useCiZip(agentId);

  const request = buildInstallRequest(state);
  const submit = () => {
    if (!request) return;
    if (state.installMethod === "pr") {
      install.mutate(request);
    } else {
      zip.mutate(request, { onSuccess: ({ blob, filename }) => downloadBlob(blob, filename) });
    }
  };

  const ctx = {
    target: target.data,
    previewReady: !!preview.data,
    workflowErrors: workflowErrors.length,
    workflowPending,
  };

  return {
    state,
    dispatch,
    repos: repos.data ?? [],
    target,
    preview,
    workflowErrors,
    workflowWarnings,
    workflowPending,
    install,
    zip,
    submit,
    canContinue: canContinue(state, ctx),
    onLastStep: state.step === STEP_INSTALL,
  };
}
