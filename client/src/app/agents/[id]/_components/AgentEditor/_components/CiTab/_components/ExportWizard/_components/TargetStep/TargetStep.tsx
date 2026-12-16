"use client";

import { useTranslations } from "next-intl";
import { Badge, Checkbox, FormField, Icon, SelectInput } from "@devdigest/ui";
import type { CiTargetCheck, Repo } from "@devdigest/shared";
import { TARGETS } from "../../constants";
import { s } from "./styles";

interface TargetStepProps {
  repos: readonly Repo[];
  repoId: string | null;
  target: CiTargetCheck | undefined;
  targetLoading: boolean;
  confirmReplace: boolean;
  onRepo: (repoId: string) => void;
  onConfirmReplace: (value: boolean) => void;
}

/** Step 1: the CI target (GitHub Actions only), the repository, and the model / replace checks. */
export function TargetStep({ repos, repoId, target, targetLoading, confirmReplace, onRepo, onConfirmReplace }: TargetStepProps) {
  const t = useTranslations("ci");
  const options = [
    { value: "", label: t("exportWizard.repoSelectPlaceholder") },
    ...repos.map((r) => ({ value: r.id, label: r.full_name })),
  ];
  const noOpenRouterId = target !== undefined && target.model.openrouter_id === null;

  return (
    <div>
      <div role="radiogroup" aria-label={t("exportWizard.steps.target")} style={s.cards}>
        {TARGETS.map((key) => (
          <button key={key} type="button" role="radio" aria-checked style={s.card}>
            <div style={s.cardHead}>
              <Icon.Workflow size={18} />
              <span style={s.cardTitle}>{t(`exportWizard.targets.${key}`)}</span>
              <Badge color="var(--accent)" bg="var(--accent-bg)">
                {t("exportWizard.recommended")}
              </Badge>
            </div>
            <div style={s.cardDesc}>{t(`exportWizard.targets.${key}Desc`)}</div>
          </button>
        ))}
      </div>

      <FormField label={t("exportWizard.repoLabel")}>
        <SelectInput value={repoId ?? ""} onChange={(v) => v && onRepo(v)} options={options} />
      </FormField>

      {repoId && targetLoading && !target && <div style={s.muted}>{t("exportWizard.generating")}</div>}

      {noOpenRouterId && target && (
        <div role="alert" style={s.warn}>
          {t("exportWizard.modelUnavailable", { model: target.model.model })}
        </div>
      )}

      {target?.other_agent && (
        <div style={s.warn}>
          <Checkbox
            checked={confirmReplace}
            onChange={onConfirmReplace}
            label={t("exportWizard.replaceConfirm", { repo: target.repo.full_name, agent: target.other_agent.name })}
          />
        </div>
      )}
    </div>
  );
}
