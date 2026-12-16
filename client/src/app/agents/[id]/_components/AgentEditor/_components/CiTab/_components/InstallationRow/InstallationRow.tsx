"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon } from "@devdigest/ui";
import type { CiInstallationView } from "@devdigest/shared";
import { ago, rejectionKey, stateLabel, stateTone, verdictKey } from "../../helpers";
import { s } from "./styles";

const TONES = {
  ok: { color: "var(--ok)", bg: "var(--ok-bg)" },
  warn: { color: "var(--warn)", bg: "var(--warn-bg)" },
  muted: { color: "var(--text-secondary)", bg: "var(--bg-hover)" },
} as const;

/** One installation: repo, target, state text, exported version, last run and the last rejected result. */
export function InstallationRow({
  installation: inst,
  onUpdate,
}: {
  installation: CiInstallationView;
  onUpdate: (e: React.MouseEvent<HTMLElement>) => void;
}) {
  const t = useTranslations("ci");
  const label = stateLabel(inst);
  const tone = TONES[stateTone(inst.state)];
  const last = inst.last_run;
  const lastAgo = last ? ago(last.ran_at, Date.now()) : null;
  const vk = last ? verdictKey(last.verdict) : null;

  return (
    <div style={s.row}>
      <div style={s.main}>
        <Icon.GitBranch size={16} />
        <span className="mono" style={s.repo}>
          {inst.repo}
        </span>
        <Badge icon="Workflow">{t("ciTab.target")}</Badge>
        <Badge dot color={tone.color} bg={tone.bg}>
          {t(`ciTab.state.${label.key}`, label.values)}
        </Badge>
        <span style={s.muted}>{t("ciTab.exportedVersion", { version: inst.exported_version })}</span>
        <div style={s.spacer} />
        {last && lastAgo && (
          <span style={s.muted}>
            {t(`runs.runStatus.${last.status}`)}
            {vk ? ` · ${t(`runs.verdict.${vk}`)}` : ""} · {t(`ciTab.ago.${lastAgo.key}`, { n: lastAgo.n })}
          </span>
        )}
        <Button size="sm" icon="RefreshCw" onClick={onUpdate}>
          {t("ciTab.updateConfig")}
        </Button>
      </div>
      {inst.last_rejection && (
        <div style={s.rejected}>
          {t("ciTab.lastRejected", { reason: t(`ciTab.rejection.${rejectionKey(inst.last_rejection.reason)}`) })}
        </div>
      )}
    </div>
  );
}
