"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, SectionLabel, Skeleton } from "@devdigest/ui";
import { usePrBlast } from "@/lib/hooks/blast";
import { BlastGraph } from "./_components/BlastGraph";
import { BlastStats } from "./_components/BlastStats";
import { BlastTree } from "./_components/BlastTree";
import { DegradedNotice } from "./_components/DegradedNotice";
import { PriorPrsAccordion } from "./_components/PriorPrsAccordion";
import { ViewToggle, type BlastView } from "./_components/ViewToggle";
import { useBlastResync } from "./hooks/useBlastResync";
import { cardState } from "./helpers";
import { s } from "./styles";

interface BlastRadiusCardProps {
  prId: string | null;
  repoId: string;
  repoFullName: string | null;
  headSha: string;
  /** True while "Prior PRs" is open and the card grows past the row height. */
  onGrowChange?: (grown: boolean) => void;
}

/** PR blast radius: what else in the repo the change can break, read from the repo-intel index. */
export function BlastRadiusCard({ prId, repoId, repoFullName, headSha, onGrowChange }: BlastRadiusCardProps) {
  const t = useTranslations("blast");
  const query = usePrBlast(prId);
  const resync = useBlastResync(repoId, prId);
  const [view, setView] = React.useState<BlastView>("tree");
  const data = query.data;
  const { state } = cardState(query, data);
  // Opening "Prior PRs" freezes the symbol map at its current height and lets the card grow,
  // so the list is added below the map instead of covering it.
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const [frozenBodyHeight, setFrozenBodyHeight] = React.useState<number | null>(null);
  const onPriorToggle = (open: boolean) => {
    setFrozenBodyHeight(open ? (bodyRef.current?.clientHeight ?? null) : null);
    onGrowChange?.(open);
  };
  const grown = frozenBodyHeight !== null;
  const cardStyle = grown ? { ...s.card, ...s.cardGrown } : s.card;
  const bodyStyle = grown ? { ...s.body, flex: "none", height: frozenBodyHeight } : s.body;

  const header = <SectionLabel icon="Workflow">{t("title")}</SectionLabel>;
  const notice = data?.degraded ? (
    <DegradedNotice
      reason={data.reason}
      canResync={data.reason !== "flag_off"}
      resyncing={resync.pending}
      onResync={resync.start}
    />
  ) : null;

  if (state === "loading") {
    return (
      <section style={s.card} data-testid="blast-radius-card" aria-busy="true">
        {header}
        <div style={s.skeletons}>
          <Skeleton height={14} width="70%" />
          <Skeleton height={14} width="90%" />
          <Skeleton height={14} width="50%" />
        </div>
      </section>
    );
  }

  if (state === "error" || !data) {
    return (
      <section style={cardStyle} data-testid="blast-radius-card">
        {header}
        <div style={s.notice}>{t("loadError")}</div>
        <div>
          <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => query.refetch()}>
            {t("retry")}
          </Button>
        </div>
      </section>
    );
  }

  if (state === "unavailable") {
    return (
      <section style={cardStyle} data-testid="blast-radius-card">
        {header}
        {notice}
        <div ref={bodyRef} style={bodyStyle}>
          <div style={s.muted}>{t("unavailable")}</div>
        </div>
        <div style={s.footer}>
          <div style={s.divider} />
          <PriorPrsAccordion prId={prId} repoFullName={repoFullName} onOpenChange={onPriorToggle} maxListHeight={frozenBodyHeight} />
        </div>
      </section>
    );
  }

  if (state === "noSymbols") {
    return (
      <section style={cardStyle} data-testid="blast-radius-card">
        {header}
        <div ref={bodyRef} style={bodyStyle}>
          <div style={s.muted}>{t("noSymbols")}</div>
        </div>
        <div style={s.footer}>
          <div style={s.divider} />
          <PriorPrsAccordion prId={prId} repoFullName={repoFullName} onOpenChange={onPriorToggle} maxListHeight={frozenBodyHeight} />
        </div>
      </section>
    );
  }

  return (
    <section style={cardStyle} data-testid="blast-radius-card">
      {header}
      {notice}
      <div style={s.statsRow}>
        <BlastStats stats={data.stats} />
        {state === "data" && (
          <span style={s.toggle}>
            <ViewToggle view={view} onChange={setView} />
          </span>
        )}
      </div>
      <div ref={bodyRef} style={bodyStyle} data-testid="blast-radius-body">
        {state === "noDownstream" ? (
          <div style={s.muted}>{t("noDownstream", { count: data.stats.symbols })}</div>
        ) : view === "graph" ? (
          <BlastGraph downstream={data.downstream} factsByFile={data.facts_by_file} />
        ) : (
          <BlastTree
            groups={data.downstream}
            changedSymbols={data.changed_symbols}
            repoFullName={repoFullName}
            indexedSha={data.indexed_sha}
            headSha={headSha}
            maxCallers={data.max_callers_per_symbol}
          />
        )}
      </div>
      <div style={s.footer}>
        <div style={s.divider} />
        <PriorPrsAccordion prId={prId} repoFullName={repoFullName} onOpenChange={onPriorToggle} maxListHeight={frozenBodyHeight} />
      </div>
    </section>
  );
}
