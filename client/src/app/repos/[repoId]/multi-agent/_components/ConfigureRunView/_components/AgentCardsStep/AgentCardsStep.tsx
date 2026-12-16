"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Checkbox, EmptyState, Skeleton } from "@devdigest/ui";
import type { Agent, AgentEstimate } from "@devdigest/shared";
import { TruncatedName } from "@/components/truncated-name";
import { estimateFor } from "@/lib/multi-agent";
import { estimateText } from "../../helpers";
import { s } from "../../styles";

/** Step 2 — one card per agent: checkbox, name, description, estimated time · cost (AC5, AC8, AC10, AC31, AC38). */
export function AgentCardsStep({
  agents,
  selected,
  estimates,
  onToggle,
  onSelectAll,
  prChosen,
  loading,
}: {
  /** No PR chosen → the empty state replaces the cards (AC7). */
  prChosen: boolean;
  loading: boolean;
  agents: ReadonlyArray<Agent>;
  selected: ReadonlySet<string>;
  estimates: ReadonlyArray<AgentEstimate> | undefined;
  onToggle: (agentId: string) => void;
  onSelectAll: () => void;
}) {
  const t = useTranslations("multiAgent.configure");
  return (
    <section>
      <div style={s.stepHead}>
        <span style={s.stepNum}>2</span>
        <h2 style={{ ...s.stepTitle, margin: 0 }}>{t("step2")}</h2>
        {prChosen && agents.length > 0 && (
          <button type="button" style={s.linkBtn} onClick={onSelectAll}>
            {t("selectAll")}
          </button>
        )}
      </div>
      {!prChosen ? (
        <EmptyState icon="Users" title={t("emptyTitle")} body={t("emptyBody")} />
      ) : loading ? (
        <Skeleton height={120} />
      ) : agents.length === 0 ? (
        <Link href="/agents" style={s.noAgentsLink}>
          {t("noAgents")}
        </Link>
      ) : (
        <div style={s.cards}>
          {agents.map((a) => (
            <div key={a.id} style={s.card(selected.has(a.id))}>
              <div style={s.cardTop}>
                <Checkbox
                  checked={selected.has(a.id)}
                  onChange={() => onToggle(a.id)}
                  label={
                    <span style={{ display: "flex", alignItems: "center", minWidth: 0 }}>
                      <span style={s.cardName}>
                        <TruncatedName text={a.name} />
                      </span>
                      {!a.enabled && <span style={s.hint}>{t("disabledHint")}</span>}
                    </span>
                  }
                />
                <span className="mono" style={s.est}>
                  {estimateText(estimateFor(estimates, a.id), t("noEstimate"))}
                </span>
              </div>
              {a.description && <p style={s.desc}>{a.description}</p>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
