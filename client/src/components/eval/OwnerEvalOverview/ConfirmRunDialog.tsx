"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { useDialogKeys } from "../hooks/useDialogKeys";
import { s } from "./styles";

type Props = {
  caseCount: number;
  model: string;
  starting: boolean;
  /** Message of a failed start, shown inside the dialog. */
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Cost guard: states how many confirmed cases a run will send to the model before it starts (NFR Cost guard). */
export function ConfirmRunDialog({ caseCount, model, starting, error, onConfirm, onCancel }: Props) {
  const t = useTranslations("evalRuns");
  const ref = useDialogKeys<HTMLDivElement>(onCancel);
  return (
    <Modal
      width={460}
      title={t("overview.confirmTitle")}
      onClose={onCancel}
      footer={
        <div style={s.confirmFooter}>
          <Button kind="ghost" size="sm" onClick={onCancel}>
            {t("overview.confirmCancel")}
          </Button>
          <Button kind="primary" size="sm" disabled={caseCount === 0} loading={starting} onClick={onConfirm}>
            {t("overview.confirmStart")}
          </Button>
        </div>
      }
    >
      <div ref={ref} style={s.confirmBody}>
        <p style={{ margin: 0 }}>
          {caseCount === 0 ? t("overview.confirmNone") : t("overview.confirmBody", { count: caseCount, model })}
        </p>
        {error && (
          <div role="alert" style={s.error}>
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}
