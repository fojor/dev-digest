"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Avatar, Badge, Icon, MonoLink } from "@devdigest/ui";
import { usePrHistory } from "@/lib/hooks/blast";
import { githubPrUrl } from "@/lib/github-urls";
import { historyState, mergedDate, noteSegments } from "./helpers";
import { s } from "./styles";

/** "Prior PRs touching these files": lazy accordion, closed by default. */
export function PriorPrsAccordion({
  prId,
  repoFullName,
  onOpenChange,
  maxListHeight,
}: {
  prId: string | null;
  repoFullName: string | null;
  /** Called with the new state when the list is opened or closed. */
  onOpenChange?: (open: boolean) => void;
  /** Cap for the open list (px); longer content scrolls inside it. */
  maxListHeight?: number | null;
}) {
  const t = useTranslations("blast");
  const [open, setOpen] = React.useState(false);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    onOpenChange?.(next);
  };
  const query = usePrHistory(prId);
  const state = historyState(query, query.data);
  const items = query.data?.history ?? [];

  return (
    <div style={s.wrap}>
      <button type="button" aria-expanded={open} onClick={toggle} style={open ? s.headerOpen : s.header}>
        <Icon.History size={14} style={{ color: "var(--text-muted)" }} />
        <span style={s.title}>{t("history.title")}</span>
        {state !== "error" && <Badge>{state === "loading" ? "…" : items.length}</Badge>}
        <Icon.ChevronDown size={15} style={open ? s.chevronOpen : s.chevron} />
      </button>
      {open && (
        <div style={maxListHeight ? { ...s.body, ...s.bodyCapped, maxHeight: maxListHeight } : s.body}>
          {state === "loading" && <div style={s.message}>{t("history.loading")}</div>}
          {state === "error" && <div style={s.message}>{t("history.error")}</div>}
          {state === "empty" && <div style={s.message}>{t("history.empty")}</div>}
          {state === "data" &&
            items.map((pr, i) => {
              const last = i === items.length - 1;
              return (
                <div key={pr.pr_number} style={last ? s.rowLast : s.row}>
                  <div style={s.rail} aria-hidden="true">
                    <span style={s.dot} />
                    {!last && <span style={s.line} />}
                  </div>
                  <div style={s.content}>
                    <div style={s.titleRow}>
                      <MonoLink href={repoFullName ? githubPrUrl(repoFullName, pr.pr_number) : undefined}>{`#${pr.pr_number}`}</MonoLink>
                      <span style={s.prTitle}>{pr.title}</span>
                    </div>
                    <div style={s.meta}>
                      <Avatar name={pr.author} size={15} />
                      {t("history.merged", {
                        author: pr.author,
                        date: mergedDate(pr.merged_at),
                      })}
                    </div>
                    {pr.notes && (
                      <div style={s.notes}>
                        {noteSegments(pr.notes).map((seg, j) =>
                          seg.kind === "code" ? (
                            <code key={j} className="mono" style={s.code}>
                              {seg.text}
                            </code>
                          ) : seg.kind === "bold" ? (
                            <strong key={j} style={s.bold}>
                              {seg.text}
                            </strong>
                          ) : (
                            <React.Fragment key={j}>{seg.text}</React.Fragment>
                          ),
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}
