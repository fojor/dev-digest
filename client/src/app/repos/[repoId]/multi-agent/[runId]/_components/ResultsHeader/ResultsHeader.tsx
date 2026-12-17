"use client";

import { useTranslations } from "next-intl";
import type { MultiAgentRunDetail } from "@devdigest/shared";
import { formatSeconds, formatUsd, truncateTitle } from "@/lib/multi-agent";
import { headerTime, type ViewMode } from "@/app/repos/[repoId]/multi-agent/[runId]/helpers";
import { s } from "./styles";

const MODES: ViewMode[] = ["columns", "tabs"];

/** PR number + title, Columns/Tabs switch and the "<N> agents · parallel · <time> total · $<cost>" line (AC30). */
export function ResultsHeader({
  detail,
  view,
  now,
  onViewChange,
}: {
  detail: MultiAgentRunDetail;
  view: ViewMode;
  /** Current time (ms) for the elapsed time while the run is in progress. */
  now: number;
  onViewChange: (mode: ViewMode) => void;
}) {
  const t = useTranslations("multiAgent.results");
  const ms = headerTime(detail, now);
  const meta = t("meta", {
    count: detail.agents.length,
    time: ms != null ? formatSeconds(ms) : t("unknownTime"),
    cost: detail.total_cost_usd != null ? formatUsd(detail.total_cost_usd) : t("unknownTime"),
  });

  return (
    <header style={s.header}>
      <div style={s.top}>
        <h1 style={s.title}>{t("title")}</h1>
        <div role="group" aria-label={t("viewSwitch")} style={s.switch}>
          {MODES.map((m) => (
            <button key={m} type="button" aria-pressed={view === m} style={s.switchBtn(view === m)} onClick={() => onViewChange(m)}>
              {t(`view.${m}`)}
            </button>
          ))}
        </div>
      </div>
      <div style={s.sub}>
        <div style={s.prLine}>
          <span className="mono" style={s.prNum}>
            #{detail.pr_number}
          </span>
          <span style={s.prTitle} title={detail.pr_title}>
            {truncateTitle(detail.pr_title)}
          </span>
        </div>
        <span className="mono" style={s.meta}>
          {meta}
          {detail.cost_partial ? ` (${t("partial")})` : ""}
        </span>
      </div>
    </header>
  );
}
