"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Icon, Modal, Skeleton, type IconName } from "@devdigest/ui";
import type { EvalRun, EvalRunComparison } from "@devdigest/shared";
import { useEvalCompare } from "@/lib/hooks/eval";
import { configVersionLabel } from "@/lib/eval-format";
import { useDialogKeys } from "../hooks/useDialogKeys";
import { formatRanAt } from "../RunsTable/helpers";
import { ConfigChanges } from "./ConfigChanges";
import { changedCases, compareCells, type CompareCellKey, type CompareTone } from "./helpers";
import { s } from "./styles";

type Props = {
  baseRunId: string;
  headRunId: string;
  /** Fingerprint of the owner's current config — a run that matches it is "Current config". */
  currentFingerprint: string | null;
  onPromote: (run: EvalRun) => void;
  onClose: () => void;
};

const TONE_COLOR: Record<CompareTone, string> = {
  better: "var(--ok)",
  worse: "var(--crit)",
  flat: "var(--text-muted)",
  none: "var(--text-muted)",
};
const TONE_ICON: Record<CompareTone, IconName | null> = { better: "ArrowUp", worse: "ArrowDown", flat: null, none: null };
const CELL_COLOR: Partial<Record<CompareCellKey, string>> = {
  recall: "var(--accent)",
  precision: "var(--ok)",
  citation: "var(--warn)",
};

/** Metric cards "old → new  Δ" (screen 04; AC-37). The arrow shows direction, the sign and text carry it too. */
function MetricCardsRow({ cmp }: { cmp: EvalRunComparison }) {
  const t = useTranslations("evalRuns");
  return (
    <div style={s.cards}>
      {compareCells(cmp).map((c) => {
        const ArrowIcon = TONE_ICON[c.tone] ? Icon[TONE_ICON[c.tone]!] : null;
        return (
          <section key={c.key} style={s.cmpCard} aria-label={t(`compare.${c.key}`)}>
            <span style={s.cmpLabel}>{t(`compare.${c.key}`)}</span>
            <span style={s.cmpValues}>
              <span className="tnum" style={s.cmpOld}>
                {c.base}
              </span>
              <Icon.ArrowRight size={12} aria-hidden style={s.cmpArrow} />
              <span className="tnum" style={{ ...s.cmpNew, color: CELL_COLOR[c.key] ?? "var(--text-primary)" }}>
                {c.head}
              </span>
              {/* De-emphasised when the case sets differ: the delta is not like-for-like (AC-38). */}
              <span
                className="tnum"
                data-testid={`delta-${c.key}`}
                style={{ ...s.cmpDelta, color: TONE_COLOR[c.tone], opacity: cmp.same_dataset ? 1 : 0.5 }}
              >
                {ArrowIcon && <ArrowIcon size={11} aria-hidden />}
                {c.delta}
              </span>
            </span>
          </section>
        );
      })}
    </div>
  );
}

function CaseChanges({ cmp }: { cmp: EvalRunComparison }) {
  const t = useTranslations("evalRuns");
  const changed = changedCases(cmp.case_changes);
  const status = (v: string | null) => t(`compare.caseStatus.${v ?? "none"}`);
  return (
    <section>
      <h3 style={s.heading}>{t("compare.casesHeading")}</h3>
      {changed.length === 0 ? (
        <p style={s.muted}>{t("compare.casesNone")}</p>
      ) : (
        <ul style={s.list}>
          {changed.map((c) => (
            <li key={c.case_id}>
              {t("compare.caseRow", { name: c.case_name, from: status(c.base_status), to: status(c.head_status) })}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PromoteSlot({
  run,
  currentFingerprint,
  onPromote,
}: {
  run: EvalRun;
  currentFingerprint: string | null;
  onPromote: (run: EvalRun) => void;
}) {
  const t = useTranslations("evalRuns");
  const version = configVersionLabel(run);
  const isCurrent = run.config.fingerprint === currentFingerprint;
  return (
    <span style={s.footerRun}>
      <span style={s.muted}>{t("compare.runLabel", { label: version, time: formatRanAt(run.started_at) })}</span>
      {isCurrent ? (
        <span>{t("compare.currentConfig")}</span>
      ) : (
        <Button kind="primary" size="sm" icon="GitBranch" onClick={() => onPromote(run)}>
          {t("compare.promote", { version })}
        </Button>
      )}
    </span>
  );
}

/** Two completed runs side by side: metric deltas, config diff, case changes, promote (AC-37–AC-40, AC-69). */
export function CompareModal({ baseRunId, headRunId, currentFingerprint, onPromote, onClose }: Props) {
  const t = useTranslations("evalRuns");
  const { data: cmp, isError, refetch } = useEvalCompare(baseRunId, headRunId);
  const ref = useDialogKeys<HTMLDivElement>(onClose);

  const skills = cmp
    ? [
        ...(cmp.config_diff.skills_added.length ? [t("config.skillsAdded", { list: cmp.config_diff.skills_added.join(", ") })] : []),
        ...(cmp.config_diff.skills_removed.length ? [t("config.skillsRemoved", { list: cmp.config_diff.skills_removed.join(", ") })] : []),
        ...(cmp.config_diff.skills_version_changed.length
          ? [t("config.skillsVersion", { list: cmp.config_diff.skills_version_changed.join(", ") })]
          : []),
      ]
    : [];

  return (
    <Modal
      width={860}
      title={
        cmp
          ? t("compare.titleVersions", { base: configVersionLabel(cmp.base), head: configVersionLabel(cmp.head) })
          : t("compare.title")
      }
      subtitle={cmp ? t("compare.subtitle", { count: cmp.head.dataset.case_count }) : undefined}
      onClose={onClose}
      footer={
        cmp ? (
          <div style={s.footer}>
            <PromoteSlot run={cmp.base} currentFingerprint={currentFingerprint} onPromote={onPromote} />
            <PromoteSlot run={cmp.head} currentFingerprint={currentFingerprint} onPromote={onPromote} />
            <Button kind="ghost" size="sm" onClick={onClose}>
              {t("compare.close")}
            </Button>
          </div>
        ) : undefined
      }
    >
      <div ref={ref} style={s.body}>
        {isError ? (
          <ErrorState title={t("compare.error")} onRetry={() => void refetch()} />
        ) : !cmp ? (
          <div role="status" aria-label={t("compare.loading")}>
            <Skeleton height={120} />
          </div>
        ) : (
          <>
            {!cmp.same_dataset && (
              <div role="alert" style={s.warning}>
                <Icon.AlertTriangle size={16} style={s.warningIcon} aria-hidden />
                <div>
                  <strong>{t("compare.datasetWarning")}</strong>
                  <div style={s.muted}>{t("compare.datasetCounts", cmp.dataset_diff)}</div>
                </div>
              </div>
            )}
            <section aria-label={t("compare.metricsHeading")}>
              <MetricCardsRow cmp={cmp} />
            </section>
            <section>
              <h3 style={s.heading}>{t("config.heading")}</h3>
              <ConfigChanges
                from={cmp.base.config}
                to={cmp.head.config}
                extra={skills}
                emptyLabel={t("config.none")}
                fromLabel={t("config.oldSide", { version: configVersionLabel(cmp.base) })}
                toLabel={t("config.newSide", { version: configVersionLabel(cmp.head) })}
              />
            </section>
            {cmp.same_dataset && <CaseChanges cmp={cmp} />}
          </>
        )}
      </div>
    </Modal>
  );
}
