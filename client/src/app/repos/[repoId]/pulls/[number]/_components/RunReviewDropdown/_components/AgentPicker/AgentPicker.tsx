/* AgentPicker — the "PICK AGENTS TO RUN" popover body of the Run Review menu.
   Mounted only while open, so the initial selection (enabled agents) is derived per open. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, Checkbox, Icon } from "@devdigest/ui";
import type { AgentEstimate } from "@devdigest/shared";
import { TruncatedName } from "@/components/truncated-name";
import { clearSelection, defaultSelection, estimateFor, formatSeconds, toggle } from "@/lib/multi-agent";
import { s } from "./styles";

export interface PickerAgent {
  id: string;
  name: string;
  enabled: boolean;
}

export function AgentPicker({
  agents,
  estimates,
  warnMerged,
  pending,
  activeRunHref,
  onRun,
}: {
  agents: ReadonlyArray<PickerAgent>;
  estimates: ReadonlyArray<AgentEstimate> | undefined;
  warnMerged: boolean;
  /** The start request is in flight — the run button is disabled (AC36). */
  pending: boolean;
  /** Results page of the multi-agent run already active for this PR (AC37). */
  activeRunHref: string | null;
  onRun: (agentIds: string[]) => void;
}) {
  const t = useTranslations("prReview");
  const [selected, setSelected] = React.useState<Set<string>>(() => defaultSelection(agents));
  const count = agents.filter((a) => selected.has(a.id)).length;

  return (
    <div style={s.panel}>
      {warnMerged && (
        <div style={s.warning}>
          <Icon.AlertTriangle size={14} />
          <span>{t("runReview.mergedWarning")}</span>
        </div>
      )}
      <div style={s.header}>
        <span style={s.heading}>{t("runReview.pickHeading")}</span>
        <button type="button" style={s.clear} onClick={() => setSelected(clearSelection())}>
          {t("runReview.clear")}
        </button>
      </div>
      {agents.length === 0 ? (
        <div style={s.empty}>
          <Link href="/agents" style={s.link}>
            {t("runReview.noAgents")}
          </Link>
        </div>
      ) : (
        <div style={s.list}>
          {agents.map((a) => {
            const est = estimateFor(estimates, a.id);
            const time =
              est?.avg_duration_ms != null ? `~${formatSeconds(est.avg_duration_ms)}` : t("runReview.noEstimate");
            return (
              <div key={a.id} style={s.row}>
                <Checkbox
                  checked={selected.has(a.id)}
                  onChange={() => setSelected((cur) => toggle(cur, a.id))}
                  label={
                    <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <span style={s.name}>
                        <TruncatedName text={a.name} />
                      </span>
                      {!a.enabled && <span style={s.hint}>{t("runReview.disabledHint")}</span>}
                      <span style={s.hint}>{time}</span>
                    </span>
                  }
                />
              </div>
            );
          })}
        </div>
      )}
      <div style={s.footer}>
        <Button
          kind="primary"
          size="sm"
          icon="Users"
          disabled={count === 0 || pending}
          onClick={() => onRun(agents.filter((a) => selected.has(a.id)).map((a) => a.id))}
        >
          {t("runReview.runMulti", { count })}
        </Button>
        {activeRunHref && (
          <div role="alert" style={s.error}>
            {t("runReview.activeRun")}{" "}
            <Link href={activeRunHref} style={s.link}>
              {t("runReview.openActiveRun")}
            </Link>
          </div>
        )}
      </div>
      <Link href="/agents" style={{ ...s.configure, textDecoration: "none" }}>
        <Icon.Settings size={13} />
        {t("runReview.configureAgents")}
      </Link>
    </div>
  );
}
