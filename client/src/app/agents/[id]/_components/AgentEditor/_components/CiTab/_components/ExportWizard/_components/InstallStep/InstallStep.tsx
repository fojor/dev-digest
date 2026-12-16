"use client";

import { useTranslations } from "next-intl";
import { Badge, Button, Icon } from "@devdigest/ui";
import type { CiInstallMethod, CiTargetCheck } from "@devdigest/shared";
import { installReasonKey, isInstallFailure } from "../../helpers";
import { s } from "./styles";

interface InstallStepProps {
  repoName: string;
  fileCount: number;
  visibility: CiTargetCheck["repo"]["visibility"];
  method: CiInstallMethod;
  onMethod: (method: CiInstallMethod) => void;
  installError: unknown;
  zipError: unknown;
  /** Set once the PR was opened / updated. */
  prUrl: string | null;
  zipDone: boolean;
}

/** Step 4: pick PR or zip, with the public-repo warning, the failure reason and the success state. */
export function InstallStep({ repoName, fileCount, visibility, method, onMethod, installError, zipError, prUrl, zipDone }: InstallStepProps) {
  const t = useTranslations("ci");
  const error = installError ?? zipError;
  const errorText = isInstallFailure(error)
    ? t(`exportWizard.installReason.${installReasonKey(error)}`)
    : error instanceof Error
      ? error.message
      : null;

  return (
    <div>
      {visibility === "public" && (
        <div role="alert" style={s.warn}>
          {t("exportWizard.publicWarning", { repo: repoName })}
        </div>
      )}

      <div role="radiogroup" aria-label={t("exportWizard.steps.install")} style={s.options}>
        <button
          type="button"
          role="radio"
          aria-checked={method === "pr"}
          onClick={() => onMethod("pr")}
          style={method === "pr" ? s.cardActive : s.card}
        >
          <div style={s.head}>
            <Icon.GitPullRequest size={16} />
            <span style={s.title}>{t("exportWizard.installCardTitle")}</span>
            <Badge color="var(--accent)" bg="var(--accent-bg)">
              {t("exportWizard.recommended")}
            </Badge>
          </div>
          <div style={s.body}>{t("exportWizard.installCardBody", { repo: repoName, count: fileCount })}</div>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={method === "zip"}
          onClick={() => onMethod("zip")}
          style={method === "zip" ? s.cardActive : s.card}
        >
          <div style={s.head}>
            <Icon.Copy size={16} />
            <span style={s.title}>{t("exportWizard.installZipTitle")}</span>
            <span style={s.body}>{t("exportWizard.installZipBody")}</span>
          </div>
        </button>
      </div>

      {errorText && (
        <div role="alert" style={s.error}>
          <div>{errorText}</div>
          {method === "pr" && isInstallFailure(error) && (
            <Button size="sm" icon="Copy" onClick={() => onMethod("zip")}>
              {t("exportWizard.installZipTitle")}
            </Button>
          )}
        </div>
      )}

      {prUrl && (
        <div role="status" style={s.ok}>
          <a href={prUrl} target="_blank" rel="noopener noreferrer">
            {t("exportWizard.viewPr")}
          </a>
        </div>
      )}
      {zipDone && (
        <div role="status" style={s.ok}>
          {t("exportWizard.zipDownloaded")}
        </div>
      )}
    </div>
  );
}
