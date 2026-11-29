import React from "react";
import { Icon } from "@devdigest/ui";
import { s } from "./styles";

/** Sticky header of one role group: click toggles the group open/closed.
    Presentational: all text arrives as props, open state is owned by the caller. */
export function DiffGroupHeader({
  label,
  color,
  countLabel,
  filesWithFindings,
  findingsLabel,
  stickyTop,
  open,
  onToggle,
}: {
  label: string;
  /** CSS colour of the role marker. */
  color: string;
  /** Translated "N files". */
  countLabel: string;
  /** Files with an active finding; null/0 hides the indicator. */
  filesWithFindings: number | null;
  /** Translated aria-label of the indicator. */
  findingsLabel: string;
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
      {filesWithFindings != null && filesWithFindings > 0 && (
        <span style={s.findings} aria-label={findingsLabel} title={findingsLabel} data-testid="group-finding-count">
          <span style={s.dot} />
          {filesWithFindings}
        </span>
      )}
      <span style={s.count}>{countLabel}</span>
    </div>
  );
}
