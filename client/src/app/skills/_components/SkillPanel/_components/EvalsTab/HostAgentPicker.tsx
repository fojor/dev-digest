/* HostAgentPicker — which workspace agent hosts the skill during eval runs (AC-77, AC-78). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { useAgents } from "@/lib/hooks/agents";
import { useSetSkillHostAgent, useSkillEvalSettings } from "@/lib/hooks/eval";
import { s } from "./styles";

export function HostAgentPicker({ skillId }: { skillId: string }) {
  const t = useTranslations("skills");
  const agents = useAgents();
  const settings = useSkillEvalSettings(skillId);
  const setHost = useSetSkillHostAgent();
  const hostId = settings.data?.host_agent_id ?? null;
  const selectId = React.useId();

  if (settings.isError) return <div style={s.error}>{t("evalsTab.host.loadError")}</div>;

  return (
    <div style={s.host}>
      <div style={s.hostRow}>
        <label htmlFor={selectId} style={s.hostLabel}>
          {t("evalsTab.host.label")}
        </label>
        <select
          id={selectId}
          style={s.select}
          value={hostId ?? ""}
          disabled={!settings.data || setHost.isPending}
          onChange={(e) => setHost.mutate({ skillId, hostAgentId: e.target.value || null })}
        >
          {hostId === null && <option value="">{t("evalsTab.host.pick")}</option>}
          {(agents.data ?? []).map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        {hostId !== null && settings.data?.host_agent_is_default && (
          <span style={s.badge}>({t("evalsTab.host.default")})</span>
        )}
      </div>
      {hostId === null && settings.data && <div style={s.hint}>{t("evalsTab.host.pick")}</div>}
      <div style={s.hint}>{t("evalsTab.host.hint")}</div>
      {setHost.isError && <div style={s.error}>{t("evalsTab.host.saveError")}</div>}
    </div>
  );
}
