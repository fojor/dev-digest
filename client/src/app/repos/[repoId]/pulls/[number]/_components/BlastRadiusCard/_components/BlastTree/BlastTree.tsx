"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, MonoLink } from "@devdigest/ui";
import type { ChangedSymbol, DownstreamImpact } from "@devdigest/shared";
import { callerHref, isCapped, symbolLabel } from "../../helpers";
import { s } from "./styles";

interface BlastTreeProps {
  groups: DownstreamImpact[];
  changedSymbols: ChangedSymbol[];
  repoFullName: string | null;
  indexedSha: string | null;
  headSha: string;
  maxCallers: number;
}

/** Collapsible symbols → callers (file:line links) → endpoint chips → cron chips. */
export function BlastTree({ groups, changedSymbols, repoFullName, indexedSha, headSha, maxCallers }: BlastTreeProps) {
  const t = useTranslations("blast");
  const [open, setOpen] = React.useState<Set<string>>(() => new Set(groups[0] ? [groups[0].symbol] : []));
  const toggle = (symbol: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(symbol)) next.delete(symbol);
      else next.add(symbol);
      return next;
    });

  return (
    <div style={s.groups}>
      {groups.map((g) => {
        const isOpen = open.has(g.symbol);
        const kind = changedSymbols.find((c) => c.name === g.symbol)?.kind ?? "";
        return (
          <div key={g.symbol}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => toggle(g.symbol)}
              style={isOpen ? s.headerOpen : s.header}
            >
              <Icon.ChevronRight size={13} style={isOpen ? s.chevronOpen : s.chevron} />
              <Icon.Code size={13} style={s.code} />
              <span className="mono" style={s.name}>
                {symbolLabel(g.symbol, kind)}
              </span>
              <span style={s.count}>{t("callerCount", { count: g.callers.length })}</span>
            </button>
            {isOpen && (
              <div style={s.body}>
                {g.callers.map((c, i) => {
                  const href = callerHref(repoFullName, indexedSha, headSha, c);
                  const last = i === g.callers.length - 1;
                  return (
                    <div key={`${c.file}:${c.line}:${c.name}`} style={s.callerRow}>
                      <span style={last ? s.lineLast : s.line} aria-hidden="true" />
                      <span style={s.tick} aria-hidden="true" />
                      <Icon.CornerDownRight size={13} style={s.muted} />
                      <MonoLink href={href ?? undefined}>{`${c.file}:${c.line}`}</MonoLink>
                      <span style={s.callerName}>{c.name}</span>
                    </div>
                  );
                })}
                {isCapped(g, maxCallers) && <div style={s.capped}>{t("callersCapped", { count: maxCallers })}</div>}
                {g.endpoints_affected.length > 0 && (
                  <div style={s.chips}>
                    {g.endpoints_affected.map((e) => (
                      <Badge key={e} mono icon="Globe" color="var(--accent-text)" bg="var(--accent-bg)">
                        {e}
                      </Badge>
                    ))}
                  </div>
                )}
                {g.crons_affected.length > 0 && (
                  <div style={s.cronChips}>
                    {g.crons_affected.map((e) => (
                      <Badge key={e} mono icon="Clock" color="var(--warn)" bg="var(--warn-bg)">
                        {e}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
