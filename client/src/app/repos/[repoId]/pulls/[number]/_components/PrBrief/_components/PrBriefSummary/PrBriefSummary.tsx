"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, SectionLabel, Skeleton } from "@devdigest/ui";
import type { BriefFact } from "@devdigest/shared";
import { VerdictBanner } from "@/app/repos/[repoId]/pulls/[number]/_components/VerdictBanner";
import { basedOnParts, generatedWithout, shortSha } from "../../helpers";
import type { latestVerdict } from "../../helpers";
import type { BriefView } from "../../types";
import { s } from "./styles";

type Verdict = ReturnType<typeof latestVerdict>;

/** The PR Brief block: controls, status, error, verdict banner, summary, "Generated without" and "Based on". */
export function PrBriefSummary({ view, verdict }: { view: BriefView; verdict: Verdict }) {
  const t = useTranslations("brief");
  const { status, brief, busy } = view;
  const facts = (list: readonly BriefFact[]) => list.map((f) => t(`facts.${f}`)).join(", ");

  const without = brief ? generatedWithout(brief.provenance.facts_missing) : [];
  const based = brief ? basedOnParts(brief.provenance) : null;

  return (
    <section style={s.card} aria-busy={busy}>
      <div style={s.header}>
        <div style={s.title}>
          <SectionLabel icon="Sparkles">{t("title")}</SectionLabel>
        </div>
        {view.outdated && brief && (
          <span style={s.outdated}>{t("outdated", { sha: shortSha(brief.provenance.head_sha) })}</span>
        )}
        <Button
          kind={brief ? "secondary" : "primary"}
          size="sm"
          icon={brief ? "RefreshCw" : "Sparkles"}
          disabled={busy || status === "loading"}
          onClick={view.generate}
        >
          {busy ? t("actions.generating") : t(brief ? "actions.regenerate" : "actions.generate")}
        </Button>
      </div>

      {verdict && (
        <VerdictBanner
          verdict={verdict.verdict}
          summary={verdict.summary}
          score={verdict.score}
          findingsCount={verdict.findingsCount}
          blockers={verdict.blockers}
          agentName={verdict.agentName}
        />
      )}

      {status === "first_generating" && (
        <div role="status" aria-label={t("skeletonLabel")} style={s.skeletons}>
          <Skeleton height={14} width="90%" />
          <Skeleton height={14} width="75%" />
          <Skeleton height={14} width="55%" />
        </div>
      )}

      {(status === "regenerating" || status === "auto_regenerating") && (
        <div role="status" style={s.statusLine}>
          {status === "auto_regenerating"
            ? t("status.regenerating", { sha: shortSha(view.headSha) })
            : t("actions.generating")}
        </div>
      )}

      {view.failureKey && (
        <div role="status" style={{ ...s.statusLine, ...s.error }}>
          <span>{t("error", { reason: t(`errors.${view.failureKey}`) })}</span>
          <Button kind="secondary" size="sm" icon="RefreshCw" onClick={view.generate}>
            {t("actions.retry")}
          </Button>
        </div>
      )}

      {status === "empty" && <p style={s.hint}>{t("empty.hint")}</p>}

      {brief && <p style={s.summary}>{brief.summary}</p>}

      {without.length > 0 && <p style={s.meta}>{t("generatedWithout", { facts: facts(without) })}</p>}

      {based && (
        <p style={s.meta}>
          {`${t("basedOn.label")}: `}
          {[
            t("basedOn.model", { model: based.model }),
            t("basedOn.commit", { sha: based.sha }),
            t("basedOn.generatedAt", { date: new Date(based.generatedAt).toLocaleString() }),
            based.used.length > 0 ? t("basedOn.used", { facts: facts(based.used) }) : null,
            based.missing.length > 0 ? t("basedOn.missing", { facts: facts(based.missing) }) : null,
            based.shortened.length > 0 ? t("basedOn.shortened", { facts: facts(based.shortened) }) : null,
            based.intentEarlier ? t("basedOn.intentEarlier") : null,
            t("basedOn.removed", { count: based.removed }),
          ]
            .filter((part): part is string => part != null)
            .join(" · ")}
        </p>
      )}
    </section>
  );
}
