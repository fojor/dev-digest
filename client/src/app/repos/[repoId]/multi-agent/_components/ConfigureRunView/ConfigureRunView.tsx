/* Configure a multi-agent review — /repos/:repoId/multi-agent. Step 1 picks the PR, step 2 the agents;
   the run goes to the results page. The ticked set is derived: until the user touches it, it is the
   enabled agents (AC5). */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useAgents, usePulls } from "@/lib/hooks";
import { useAgentEstimates, useStartMultiAgentRun } from "@/lib/hooks/multi-agent";
import { useRepoNotFound } from "@/lib/repo-context";
import {
  activeRunIdFromError,
  defaultSelection,
  multiAgentResultsHref,
  selectAll,
  toggle,
  totalEstimate,
} from "@/lib/multi-agent";
import { canRun, prOptions, totalParts } from "./helpers";
import { s } from "./styles";
import { PrSelectStep } from "./_components/PrSelectStep";
import { AgentCardsStep } from "./_components/AgentCardsStep";
import { RunBar } from "./_components/RunBar";

export function ConfigureRunView() {
  const t = useTranslations("multiAgent");
  const { repoId } = useParams<{ repoId: string }>();
  const router = useRouter();
  const search = useSearchParams();
  const repoNotFound = useRepoNotFound(repoId);
  const { data: pulls } = usePulls(repoId);
  const { data: agents, isLoading: agentsLoading } = useAgents();
  const { data: estimates } = useAgentEstimates();
  const start = useStartMultiAgentRun();

  const [chosenPrId, setChosenPrId] = React.useState<string | null>(null);
  const [touched, setTouched] = React.useState<Set<string> | null>(null);
  const prId = chosenPrId ?? search.get("pr") ?? "";
  const agentList = agents ?? [];
  const selected = touched ?? defaultSelection(agentList);

  const crumb = [
    { label: t("results.title"), href: `/repos/${repoId}/multi-agent` },
    { label: t("configure.crumb") },
  ];

  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  const run = () => {
    start.mutate(
      { prId, agentIds: agentList.filter((a) => selected.has(a.id)).map((a) => a.id) },
      { onSuccess: (started) => router.push(multiAgentResultsHref(repoId, started.id)) },
    );
  };

  const activeRunId = activeRunIdFromError(start.error);
  const total = totalParts(totalEstimate(selected, estimates), t("configure.noEstimate"));

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        <header>
          <h1 style={s.title}>{t("configure.title")}</h1>
          <p style={s.subtitle}>{t("configure.subtitle")}</p>
        </header>

        <PrSelectStep
          options={prOptions(pulls, t("configure.selectPr"))}
          value={prId}
          onChange={(id) => {
            setChosenPrId(id);
            start.reset();
          }}
        />

        <AgentCardsStep
          prChosen={prId !== ""}
          loading={agentsLoading}
          agents={agentList}
          selected={selected}
          estimates={estimates}
          onToggle={(id) => setTouched(toggle(selected, id))}
          onSelectAll={() => setTouched(selectAll(agentList))}
        />

        <RunBar
          count={selected.size}
          enabled={canRun({ prId, count: selected.size, pending: start.isPending })}
          pending={start.isPending}
          totalTime={total.time}
          totalCost={total.cost}
          errorMessage={start.error && !activeRunId ? start.error.message : null}
          activeRunHref={activeRunId ? multiAgentResultsHref(repoId, activeRunId) : null}
          onRun={run}
        />
      </div>
    </AppShell>
  );
}
