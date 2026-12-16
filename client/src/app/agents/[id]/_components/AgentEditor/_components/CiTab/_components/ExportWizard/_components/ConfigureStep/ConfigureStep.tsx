"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon } from "@devdigest/ui";
import type { CiPostAs, CiTargetCheck, CiTrigger } from "@devdigest/shared";
import {
  GITHUB_TOKEN_NAME,
  OPENROUTER_KEY_NAME,
  POST_AS_OPTIONS,
  SECRET_STATUS_KEYS,
  TRIGGER_VALUES,
} from "../../constants";
import type { ConfigureChange } from "../../types";
import { s } from "./styles";

interface ConfigureStepProps {
  triggers: readonly CiTrigger[];
  postAs: CiPostAs;
  target: CiTargetCheck | undefined;
  /** A change waiting for the "replace your manual edits" answer (AC11). */
  pendingChange: ConfigureChange | null;
  onChange: (change: ConfigureChange) => void;
  onConfirmChange: () => void;
  onCancelChange: () => void;
}

/** Step 3: triggers, expected secrets, "Post results as", and the required-check hint. */
export function ConfigureStep({ triggers, postAs, target, pendingChange, onChange, onConfirmChange, onCancelChange }: ConfigureStepProps) {
  const t = useTranslations("ci");
  const [copied, setCopied] = React.useState(false);
  const status = target?.secrets.OPENROUTER_API_KEY ?? "unknown";
  const checkName = target?.check_name ?? "";

  const copy = () => {
    void navigator.clipboard
      .writeText(checkName)
      .then(() => setCopied(true))
      .catch(() => setCopied(false));
  };

  return (
    <div>
      <div style={s.label}>{t("exportWizard.triggerLabel")}</div>
      <div style={s.row}>
        {TRIGGER_VALUES.map((tr) => (
          <button
            key={tr}
            type="button"
            role="checkbox"
            aria-checked={triggers.includes(tr)}
            onClick={() => onChange({ kind: "trigger", trigger: tr })}
            style={triggers.includes(tr) ? s.chipOn : s.chip}
          >
            {triggers.includes(tr) && <Icon.Check size={12} />}
            {t(`exportWizard.triggers.${tr}`)}
          </button>
        ))}
      </div>

      <div style={s.label}>{t("exportWizard.secretsLabel")}</div>
      <table style={s.table}>
        <tbody>
          <tr>
            <td className="mono" style={s.cellName}>{OPENROUTER_KEY_NAME}</td>
            <td style={s.cellDesc}>{t("exportWizard.secretOpenRouterDesc")}</td>
            <td style={s.cellEnd}>
              <Badge
                dot
                color={status === "set" ? "var(--ok)" : "var(--warn)"}
                bg={status === "set" ? "var(--ok-bg)" : "var(--warn-bg)"}
              >
                {t(`exportWizard.secretStatus.${SECRET_STATUS_KEYS[status]}`)}
              </Badge>
            </td>
          </tr>
          <tr>
            <td className="mono" style={s.cellName}>{GITHUB_TOKEN_NAME}</td>
            <td style={s.cellDesc}>{t("exportWizard.secretAutoProvided")}</td>
            <td style={s.cellEnd}>
              <Badge dot color="var(--ok)" bg="var(--ok-bg)">
                {t("exportWizard.secretReady")}
              </Badge>
            </td>
          </tr>
        </tbody>
      </table>
      <div style={s.note}>{t("exportWizard.secretNote", { key: OPENROUTER_KEY_NAME })}</div>

      <div style={s.label}>{t("exportWizard.postResultsLabel")}</div>
      <div role="radiogroup" aria-label={t("exportWizard.postResultsLabel")} style={s.radios}>
        {POST_AS_OPTIONS.map((o, i) => (
          <label key={o.value} style={s.radio}>
            <input
              type="radio"
              name="post-as"
              value={o.value}
              checked={postAs === o.value}
              onChange={() => onChange({ kind: "post_as", value: o.value })}
            />
            {t(`exportWizard.postAs.${o.labelKey}`)}
            {i === 0 && (
              <Badge color="var(--accent)" bg="var(--accent-bg)">
                {t("exportWizard.recommended")}
              </Badge>
            )}
          </label>
        ))}
      </div>

      {pendingChange && (
        <div role="alertdialog" aria-label={t("exportWizard.replaceEditsConfirm")} style={s.confirm}>
          <div>{t("exportWizard.replaceEditsConfirm")}</div>
          <div style={s.row}>
            <Button kind="primary" size="sm" onClick={onConfirmChange}>
              {t("exportWizard.replaceEditsYes")}
            </Button>
            <Button size="sm" onClick={onCancelChange}>
              {t("exportWizard.replaceEditsNo")}
            </Button>
          </div>
        </div>
      )}

      <div style={s.hint}>
        <Icon.Info size={16} style={s.hintIcon} />
        <div>
          <div>{t("exportWizard.blockMergeHint")}</div>
          <div style={s.checkRow}>
            <span>{t("exportWizard.checkNameLabel")}</span>
            <code className="mono">{checkName}</code>
            <Button size="sm" icon="Copy" onClick={copy}>
              {copied ? t("exportWizard.copied") : t("exportWizard.copy")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
