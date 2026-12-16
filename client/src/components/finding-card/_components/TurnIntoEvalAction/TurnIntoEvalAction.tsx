/* TurnIntoEvalAction — the finding card's eval action: create a case from the finding (draft → modal),
   open the case it already produced, or a disabled button explaining why not (AC-1, AC-2, AC-8). */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { EvalCaseLink, FindingRecord } from "@devdigest/shared";
import { EvalCaseModal } from "@/components/eval/EvalCaseModal";
import { buildEvalCaseModalLabels } from "@/components/eval/case-labels";
import { useEvalCase, useEvalCaseDraft } from "@/lib/hooks/eval";
import { notify } from "@/lib/toast";
import { actionState } from "./helpers";

type Props = {
  finding: FindingRecord;
  agentId?: string | null;
  link?: EvalCaseLink | null;
};

/** Loads the draft (a GET that persists nothing, AC-3) and shows the create modal. */
function CreateModal({ findingId, onClose }: { findingId: string; onClose: () => void }) {
  const tc = useTranslations("evalCases");
  const draft = useEvalCaseDraft(findingId, true);
  const failed = draft.isError;
  const message = draft.error instanceof Error ? draft.error.message : "";
  React.useEffect(() => {
    if (!failed) return;
    notify.error(message);
    onClose();
  }, [failed, message, onClose]);
  if (!draft.data) return null;
  return (
    <EvalCaseModal mode="create-from-draft" draft={draft.data} labels={buildEvalCaseModalLabels(tc)} onClose={onClose} />
  );
}

function OpenModal({ caseId, onClose }: { caseId: string; onClose: () => void }) {
  const tc = useTranslations("evalCases");
  const evalCase = useEvalCase(caseId);
  const failed = evalCase.isError;
  const message = evalCase.error instanceof Error ? evalCase.error.message : "";
  React.useEffect(() => {
    if (!failed) return;
    notify.error(message);
    onClose();
  }, [failed, message, onClose]);
  if (!evalCase.data) return null;
  return (
    <EvalCaseModal
      key={evalCase.data.id}
      mode="edit"
      evalCase={evalCase.data}
      labels={buildEvalCaseModalLabels(tc)}
      onClose={onClose}
    />
  );
}

export function TurnIntoEvalAction({ finding, agentId, link }: Props) {
  const t = useTranslations("evalCases");
  const [modal, setModal] = React.useState(false);
  const close = React.useCallback(() => setModal(false), []);
  const state = actionState(finding, agentId, link);
  const disabled = state === "disabled:decide" || state === "disabled:no_agent";
  const tooltip =
    state === "disabled:decide" ? t("findingAction.decideFirst") : state === "disabled:no_agent" ? t("findingAction.noAgent") : undefined;

  return (
    <>
      {/* A disabled button gets no hover events and no focus, so the tooltip sits on a wrapper that is
          focusable while the button is disabled (the reason stays reachable by keyboard, WCAG 2.1 AA). */}
      <span
        title={tooltip}
        tabIndex={tooltip ? 0 : undefined}
        role={tooltip ? "group" : undefined}
        aria-label={tooltip ? `${t("findingAction.turnInto")}. ${tooltip}` : undefined}
        style={{ display: "inline-flex" }}
      >
        <Button
          kind="secondary"
          size="sm"
          icon="FlaskConical"
          disabled={disabled}
          aria-disabled={disabled}
          onClick={() => setModal(true)}
        >
          {state === "open" ? t("findingAction.open") : t("findingAction.turnInto")}
        </Button>
      </span>
      {/* Portalled to <body>: inside the card the modal would sit in the card's stacking context. */}
      {modal &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            {state === "create" && <CreateModal findingId={finding.id} onClose={close} />}
            {state === "open" && link && <OpenModal caseId={link.case_id} onClose={close} />}
          </>,
          document.body,
        )}
    </>
  );
}
