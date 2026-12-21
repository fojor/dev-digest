"use client";

import { useTranslations } from "next-intl";
import type { CiRunView } from "@devdigest/shared";
import { ago, verdictKey } from "../../helpers";
import { s } from "./styles";

/** The agent's most recent CI runs. Every string from GitHub / the result file renders as plain text (UT3, UT5). */
export function RecentCiRuns({ runs }: { runs: readonly CiRunView[] }) {
  const t = useTranslations("ci");
  return (
    <section>
      <h3 style={s.title}>{t("ciTab.recentRuns")}</h3>
      {runs.length === 0 ? (
        <div style={s.muted}>{t("ciTab.noRuns")}</div>
      ) : (
        <ul style={s.list}>
          {runs.map((r) => {
            const vk = verdictKey(r.verdict);
            const when = ago(r.ran_at, Date.now());
            return (
              <li key={r.id} style={s.item}>
                <span className="mono" style={s.repo}>
                  {r.repo}
                </span>
                <span className="mono">#{r.pr_number}</span>
                <span>{r.status === "completed" && vk ? t(`runs.verdict.${vk}`) : t(`runs.runStatus.${r.status}`)}</span>
                <span style={s.muted}>{t(`ciTab.ago.${when.key}`, { n: when.n })}</span>
                <span style={s.spacer} />
                {r.job_url && (
                  <a href={r.job_url} target="_blank" rel="noopener noreferrer">
                    {t("runs.viewJob")}
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
