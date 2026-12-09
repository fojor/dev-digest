/* EvalsTab — a saved skill's evals: host agent picker, the eval overview and the skill's cases. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { CaseList } from "@/components/eval/CaseList";
import { CasesHeader } from "@/components/eval/CasesHeader";
import { EvalCaseModal } from "@/components/eval/EvalCaseModal";
import { OwnerEvalOverview } from "@/components/eval/OwnerEvalOverview";
import { buildCaseListLabels, buildEvalCaseModalLabels } from "@/components/eval/case-labels";
import { useOwnerEvalCases } from "@/lib/hooks/eval";
import { HostAgentPicker } from "./HostAgentPicker";
import { s } from "./styles";

export function EvalsTab({ skillId, skillName }: { skillId: string; skillName: string }) {
  const t = useTranslations("skills");
  const tc = useTranslations("evalCases");
  const [open, setOpen] = React.useState<EvalCase | null>(null);
  const cases = useOwnerEvalCases("skill", skillId);

  return (
    <div style={s.wrap}>
      <HostAgentPicker skillId={skillId} />
      {/* Same layout as the agent Evals tab (screens 05, 07): metrics, then the cases, then trend and runs. */}
      <OwnerEvalOverview
        ownerKind="skill"
        ownerId={skillId}
        runButton={false}
        header={<SectionLabel icon="Gauge">{t("evalsTab.metrics")}</SectionLabel>}
        topEnd={
          <Link href={`/eval/skills/${skillId}`} style={s.link}>
            {t("evalsTab.dashboard")}
          </Link>
        }
        afterMetrics={
          <section>
            <CasesHeader
              ownerKind="skill"
              ownerId={skillId}
              cases={cases.data ?? []}
              labels={{
                title: t("evalsTab.cases"),
                passing: (passed, total) => t("evalsTab.passing", { passed, total }),
                runAll: t("evalsTab.runAll"),
              }}
            />
            <CaseList cases={cases.data ?? []} labels={buildCaseListLabels(tc)} onOpen={setOpen} />
          </section>
        }
      />
      {open && (
        <EvalCaseModal
          key={open.id}
          mode="edit"
          evalCase={open}
          ownerName={skillName}
          labels={buildEvalCaseModalLabels(tc)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
