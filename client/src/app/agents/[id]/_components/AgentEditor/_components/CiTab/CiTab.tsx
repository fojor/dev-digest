"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, SelectInput } from "@devdigest/ui";
import type { CiFailOn } from "@devdigest/shared";
import { useAgentCi, useCiSync } from "@/lib/hooks/ci";
import { useUpdateAgent } from "@/lib/hooks/agents";
import { CI_FAIL_ON_VALUES } from "../../constants";
import { ExportWizard, type WizardInitial } from "./_components/ExportWizard";
import { InstallationRow } from "./_components/InstallationRow";
import { RecentCiRuns } from "./_components/RecentCiRuns";
import { pickUpdateTarget, toWizardInitial } from "./helpers";
import { s } from "./styles";

interface WizardOpen {
  initial?: WizardInitial;
  opener: HTMLElement | null;
}

/** The agent's CI tab: where it is installed, the exported version / state, Fail CI on, and its CI history. */
export function CiTab({ agentId, agentName }: { agentId: string; agentName: string }) {
  const t = useTranslations("ci");
  const ta = useTranslations("agents");
  const { data, isLoading, isError } = useAgentCi(agentId);
  const { mutate: sync } = useCiSync();
  const update = useUpdateAgent();
  const [wizard, setWizard] = React.useState<WizardOpen | null>(null);

  // Pull fresh GitHub state once when the tab opens (AC28, AC34).
  React.useEffect(() => {
    sync({ agent_id: agentId });
  }, [agentId, sync]);

  if (isLoading) return <div style={s.muted}>{t("ciTab.loading")}</div>;
  if (isError || !data) return <div role="alert" style={s.muted}>{t("ciTab.loadError")}</div>;

  const open = (e: React.MouseEvent<HTMLElement>, initial?: WizardInitial) =>
    setWizard({ initial, opener: e.currentTarget });
  const updateTarget = pickUpdateTarget(data.installations);
  const failOn: CiFailOn =
    update.isPending && update.variables?.patch.ci_fail_on
      ? update.variables.patch.ci_fail_on
      : (update.data?.ci_fail_on ?? data.agent.ci_fail_on);
  const failOnOptions = CI_FAIL_ON_VALUES.map((v) => ({ value: v, label: ta(`config.ciFailOnOptions.${v}`) }));

  return (
    <div>
      <div style={s.header}>
        <h2 style={s.heading}>{t("ciTab.heading")}</h2>
        <Badge dot color="var(--ok)" bg="var(--ok-bg)">
          {t("ciTab.activeIn", { count: data.active_count })}
        </Badge>
        <div style={s.spacer} />
        <Button
          icon="RefreshCw"
          disabled={!updateTarget}
          onClick={(e) => updateTarget && open(e, toWizardInitial(updateTarget))}
        >
          {t("ciTab.updateConfig")}
        </Button>
        <Button kind="primary" icon="Plus" onClick={(e) => open(e)}>
          {t("ciTab.addToCi")}
        </Button>
      </div>

      <ul style={s.list}>
        {data.installations.map((inst) => (
          <li key={inst.id}>
            <InstallationRow installation={inst} onUpdate={(e) => open(e, toWizardInitial(inst))} />
          </li>
        ))}
        <li>
          <button type="button" style={s.addRow} onClick={(e) => open(e)}>
            <Icon.Plus size={14} />
            {t("ciTab.addRepository")}
          </button>
        </li>
      </ul>

      <div style={s.failOn}>
        <span style={s.failOnLabel}>{t("ciTab.failOnLabel")}</span>
        <div style={s.failOnSelect}>
          <SelectInput
            mono={false}
            value={failOn}
            options={failOnOptions}
            onChange={(v) =>
              update.mutate(
                { id: agentId, patch: { ci_fail_on: v as CiFailOn } },
                { onSuccess: () => sync({ agent_id: agentId }) }
              )
            }
          />
        </div>
      </div>

      <RecentCiRuns runs={data.recent_runs} />

      {wizard && (
        <ExportWizard
          agentId={agentId}
          agentName={agentName}
          initial={wizard.initial}
          returnFocusTo={wizard.opener}
          onClose={() => setWizard(null)}
        />
      )}
    </div>
  );
}
