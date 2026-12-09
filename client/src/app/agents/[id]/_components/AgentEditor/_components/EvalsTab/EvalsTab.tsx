/* EvalsTab — the agent's eval overview (metrics, trend, runs, run all) plus its eval cases
   (open / edit in the case modal). */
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
import { s } from "./styles";

export function EvalsTab({ agentId, agentName }: { agentId: string; agentName: string }) {
  const t = useTranslations("agents");
  const tc = useTranslations("evalCases");
  const [open, setOpen] = React.useState<EvalCase | null>(null);
  const cases = useOwnerEvalCases("agent", agentId);

  return (
    <div style={s.wrap}>
      {/* Screen 05: "Eval metrics" header with the dashboard link, metric cards, then the cases;
          trend and run history follow. "Run all evals" in the cases header starts a run. */}
      <OwnerEvalOverview
        ownerKind="agent"
        ownerId={agentId}
        runButton={false}
        header={<SectionLabel icon="Gauge">{t("evalsTab.metrics")}</SectionLabel>}
        topEnd={
          <Link href={`/eval/agents/${agentId}`} style={s.link}>
            {t("evalsTab.dashboard")}
          </Link>
        }
        afterMetrics={
          <section>
            <CasesHeader
              ownerKind="agent"
              ownerId={agentId}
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
          ownerName={agentName}
          labels={buildEvalCaseModalLabels(tc)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
