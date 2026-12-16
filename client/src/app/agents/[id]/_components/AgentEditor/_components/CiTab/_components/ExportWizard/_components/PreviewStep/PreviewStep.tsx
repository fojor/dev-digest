"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, Textarea } from "@devdigest/ui";
import type { CiPreviewFile, CiWorkflowCheck } from "@devdigest/shared";
import { WORKFLOW_RULE_KEYS } from "../../constants";
import { formatSize } from "../../helpers";
import { s } from "./styles";

type Issue = CiWorkflowCheck["errors"][number];

interface PreviewStepProps {
  files: readonly CiPreviewFile[] | undefined;
  loading: boolean;
  failed: boolean;
  /** The user's edit of the workflow, or null while the generated text is used. */
  workflowText: string | null;
  pending: boolean;
  errors: readonly Issue[];
  warnings: readonly Issue[];
  onEditWorkflow: (text: string) => void;
}

/** Step 2: the files the export creates; only the workflow is editable. Nothing here is sent to GitHub. */
export function PreviewStep({ files, loading, failed, workflowText, pending, errors, warnings, onEditWorkflow }: PreviewStepProps) {
  const t = useTranslations("ci");
  const [picked, setPicked] = React.useState<string | null>(null);

  if (failed) return <div role="alert" style={s.muted}>{t("exportWizard.previewError")}</div>;
  if (!files) return <div style={s.muted}>{loading ? t("exportWizard.generating") : ""}</div>;

  const selected = files.find((f) => f.path === picked) ?? files.find((f) => f.kind === "workflow") ?? files[0];
  const ruleText = (i: Issue) =>
    t("exportWizard.lineRule", { line: i.line, rule: t(`exportWizard.workflowRule.${WORKFLOW_RULE_KEYS[i.rule]}`) });

  return (
    <div>
      <div style={s.panes}>
        <div style={s.list}>
          <div style={s.listLabel}>{t("exportWizard.filesToCreate")}</div>
          <ul style={s.ul} aria-label={t("exportWizard.filesToCreate")}>
            {files.map((f) => (
              <li key={f.path}>
                <button
                  type="button"
                  aria-current={f.path === selected?.path}
                  onClick={() => setPicked(f.path)}
                  style={f.path === selected?.path ? s.fileActive : s.file}
                >
                  <Icon.FileText size={14} />
                  <span className="mono" style={s.path}>
                    {f.path}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        {selected && (
          <div style={s.viewer}>
            <div style={s.viewerHead}>
              <span className="mono" style={s.path}>
                {selected.path}
              </span>
              {selected.editable && (
                <Badge icon="Edit">{t("exportWizard.editable")}</Badge>
              )}
            </div>
            <div style={s.viewerBody}>
              {selected.kind === "runner" ? (
                <div style={s.muted}>
                  {t("exportWizard.runnerMeta", {
                    version: selected.runner_version ?? "",
                    size: formatSize(selected.size_bytes),
                  })}
                </div>
              ) : selected.editable ? (
                <Textarea mono rows={16} value={workflowText ?? selected.contents ?? ""} onChange={onEditWorkflow} />
              ) : (
                <pre className="mono" style={s.pre}>
                  {selected.contents ?? ""}
                </pre>
              )}
            </div>
          </div>
        )}
      </div>

      {pending && <div style={s.muted}>{t("exportWizard.checkingWorkflow")}</div>}
      {errors.length > 0 && (
        <ul role="alert" style={s.errors}>
          {errors.map((e, i) => (
            <li key={`e${i}`}>{ruleText(e)}</li>
          ))}
        </ul>
      )}
      {warnings.length > 0 && (
        <ul style={s.warnings}>
          {warnings.map((w, i) => (
            <li key={`w${i}`}>{ruleText(w)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
