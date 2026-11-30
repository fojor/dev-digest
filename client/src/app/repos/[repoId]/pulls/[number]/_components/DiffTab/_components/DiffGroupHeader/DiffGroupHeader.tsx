import React from "react";
import { Icon, SEV, type Severity } from "@devdigest/ui";
import { s } from "./styles";

export interface SeverityCount {
  severity: Severity;
  count: number;
  /** Translated aria-label / tooltip, e.g. "2 blocker". */
  label: string;
}

/** Sticky header of one role group: the left side toggles the group open/closed;
    the per-severity counters filter the group's files (click again to clear).
    Presentational: all text arrives as props, state is owned by the caller. */
export function DiffGroupHeader({
  label,
  color,
  countLabel,
  severityCounts,
  activeSeverity,
  onSelectSeverity,
  filterLabel,
  stickyTop,
  open,
  onToggle,
}: {
  label: string;
  /** CSS colour of the role marker. */
  color: string;
  /** Translated "N files" (or "M of N files" while filtered). */
  countLabel: string;
  /** Active findings per severity, strongest first; null or empty hides them. */
  severityCounts: SeverityCount[] | null;
  /** The severity the group is filtered to, if any. */
  activeSeverity: Severity | null;
  onSelectSeverity: (severity: Severity) => void;
  /** Translated aria-label of the counter group. */
  filterLabel: string;
  stickyTop?: number;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div style={s.root(stickyTop ?? 0)} data-testid="diff-group-header">
      <button type="button" style={s.toggle} onClick={onToggle} aria-expanded={open}>
        <Icon.ChevronRight size={13} style={s.chevron(open)} />
        <span style={s.marker(color)} aria-hidden data-testid="group-role-marker" />
        <span style={s.label}>{label}</span>
      </button>
      {severityCounts && severityCounts.length > 0 && (
        <span role="group" aria-label={filterLabel} style={s.findings} data-testid="group-finding-count">
          {severityCounts.map((c) => {
            const active = activeSeverity === c.severity;
            return (
              <button
                key={c.severity}
                type="button"
                aria-pressed={active}
                style={s.severityChip(SEV[c.severity].c, active)}
                aria-label={c.label}
                title={c.label}
                onClick={() => onSelectSeverity(c.severity)}
                data-testid={`group-severity-${c.severity}`}
              >
                {c.count}
              </button>
            );
          })}
        </span>
      )}
      <span style={s.count}>{countLabel}</span>
    </div>
  );
}
