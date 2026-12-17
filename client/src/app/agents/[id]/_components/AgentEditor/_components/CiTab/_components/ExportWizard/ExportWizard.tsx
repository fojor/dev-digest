"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ExportWizardSteps, Modal } from "@devdigest/ui";
import { STEPS, STEP_CONFIGURE, STEP_INSTALL, STEP_PREVIEW, STEP_TARGET } from "./constants";
import { useDialogFocus } from "./hooks/useDialogFocus";
import { useExportWizard } from "./hooks/useExportWizard";
import { TargetStep } from "./_components/TargetStep";
import { PreviewStep } from "./_components/PreviewStep";
import { ConfigureStep } from "./_components/ConfigureStep";
import { InstallStep } from "./_components/InstallStep";
import type { WizardInitial } from "./types";
import { s } from "./styles";

interface ExportWizardProps {
  agentId: string;
  agentName: string;
  initial?: WizardInitial;
  onClose: () => void;
  /** The element that opened the dialog; focus returns to it on close (NFR7). */
  returnFocusTo?: HTMLElement | null;
}

/** "Export to CI" dialog: Target → Preview → Configure → Install. */
export function ExportWizard({ agentId, agentName, initial, onClose, returnFocusTo }: ExportWizardProps) {
  const t = useTranslations("ci");
  const w = useExportWizard(agentId, initial);
  const focus = useDialogFocus({ onClose, returnFocusTo });
  const { state, dispatch } = w;

  const stepLabels = STEPS.map((k) => t(`exportWizard.steps.${k}`));
  const announcement = t("exportWizard.stepAnnouncement", {
    current: state.step + 1,
    total: STEPS.length,
    name: stepLabels[state.step] ?? "",
  });
  const finished = !!w.install.data || w.zip.isSuccess;

  const footer = (
    <div style={s.footer}>
      {state.step > STEP_TARGET && !finished && (
        <Button icon="ChevronLeft" onClick={() => dispatch({ type: "step", step: state.step - 1 })}>
          {t("exportWizard.back")}
        </Button>
      )}
      <div style={s.spacer} />
      {state.step === STEP_INSTALL ? (
        finished ? (
          <Button kind="primary" onClick={onClose}>
            {t("exportWizard.done")}
          </Button>
        ) : (
          <Button
            kind="primary"
            icon="Check"
            loading={w.install.isPending || w.zip.isPending}
            disabled={w.install.isPending || w.zip.isPending}
            onClick={w.submit}
          >
            {w.install.isPending ? t("exportWizard.installing") : t("exportWizard.install")}
          </Button>
        )
      ) : (
        <Button
          kind="primary"
          iconRight="ArrowRight"
          disabled={!w.canContinue}
          onClick={() => dispatch({ type: "step", step: state.step + 1 })}
        >
          {t("exportWizard.continue")}
        </Button>
      )}
    </div>
  );

  return (
    <div ref={focus.ref} onKeyDown={focus.onKeyDown} style={s.wrapper}>
      <Modal
        width={860}
        title={t("exportWizard.title")}
        subtitle={t("exportWizard.subtitle", { agentName })}
        onClose={onClose}
        footer={footer}
      >
        <div style={s.stepsBar}>
          <ExportWizardSteps step={state.step} labels={stepLabels} />
          <span aria-live="polite" role="status" style={s.visuallyHidden}>
            {announcement}
          </span>
        </div>
        <div style={s.body}>
          {state.step === STEP_TARGET && (
            <TargetStep
              repos={w.repos}
              repoId={state.repoId}
              target={w.target.data}
              targetLoading={w.target.isFetching}
              confirmReplace={state.confirmReplace}
              onRepo={(repoId) => dispatch({ type: "repo", repoId })}
              onConfirmReplace={(value) => dispatch({ type: "confirmReplace", value })}
            />
          )}
          {state.step === STEP_PREVIEW && (
            <PreviewStep
              files={w.preview.data?.files}
              loading={w.preview.isFetching}
              failed={w.preview.isError}
              workflowText={state.workflowText}
              pending={w.workflowPending}
              errors={w.workflowErrors}
              warnings={w.workflowWarnings}
              onEditWorkflow={(text) => dispatch({ type: "editWorkflow", text })}
            />
          )}
          {state.step === STEP_CONFIGURE && (
            <ConfigureStep
              triggers={state.triggers}
              postAs={state.postAs}
              target={w.target.data}
              pendingChange={state.pendingChange}
              onChange={(change) => dispatch({ type: "change", change })}
              onConfirmChange={() => dispatch({ type: "confirmChange" })}
              onCancelChange={() => dispatch({ type: "cancelChange" })}
            />
          )}
          {state.step === STEP_INSTALL && (
            <InstallStep
              repoName={w.target.data?.repo.full_name ?? ""}
              fileCount={w.preview.data?.files.length ?? 0}
              visibility={w.target.data?.repo.visibility ?? "unknown"}
              method={state.installMethod}
              onMethod={(value) => dispatch({ type: "installMethod", value })}
              installError={w.install.error}
              zipError={w.zip.error}
              prUrl={w.install.data?.pr_url ?? null}
              zipDone={w.zip.isSuccess}
            />
          )}
        </div>
      </Modal>
    </div>
  );
}
