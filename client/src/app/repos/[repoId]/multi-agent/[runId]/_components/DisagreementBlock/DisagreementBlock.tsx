"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Toggle } from "@devdigest/ui";
import type { MultiAgentRunDetail } from "@devdigest/shared";
import { TruncatedName } from "@/components/truncated-name";
import { agentLabel } from "@/app/repos/[repoId]/multi-agent/[runId]/helpers";
import { verdictCells, verdictColor, verdictKey, visibleIssues } from "./helpers";
import { s } from "./styles";

/** "WHERE AGENTS DISAGREE": one row per issue with a verdict per agent of the run (AC24, AC25, AC26). */
export function DisagreementBlock({ detail }: { detail: MultiAgentRunDetail }) {
  const t = useTranslations("multiAgent");
  const [onlyConflicts, setOnlyConflicts] = React.useState(false);
  const rows = visibleIssues(detail.issues, onlyConflicts);

  return (
    <section style={s.block} aria-labelledby="disagree-title">
      <div style={s.head}>
        <h2 id="disagree-title" style={s.title}>
          {t("disagree.title")}
        </h2>
        <label style={s.toggle}>
          <span>{t("disagree.onlyConflicts")}</span>
          <Toggle on={onlyConflicts} onChange={setOnlyConflicts} />
        </label>
      </div>

      {!detail.comparable ? (
        <p style={s.note}>{t("disagree.needTwo")}</p>
      ) : rows.length === 0 ? (
        <p style={s.note}>{t("disagree.noRows")}</p>
      ) : (
        <ul style={s.rows}>
          {rows.map((issue) => (
            <li key={issue.key} style={s.row}>
              <div style={s.rowHead}>
                <span className="mono" style={s.loc}>
                  {t("disagree.location", { file: issue.file, line: issue.line })}
                </span>
                <span style={s.issueTitle}>{issue.title}</span>
              </div>
              <div style={s.cells}>
                {verdictCells(issue, detail.agents).map(({ run, verdict }) => (
                  <div key={run.run_id} style={s.cell}>
                    <div style={s.agent}>
                      <TruncatedName text={agentLabel(run.agent_name, run.agent_deleted, t("results.deletedSuffix"))} />
                    </div>
                    <span style={s.verdict}>
                      <span aria-hidden="true" style={s.dot(verdictColor(verdict))} />
                      {t(verdictKey(verdict))}
                    </span>
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
