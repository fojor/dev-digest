import type { CSSProperties } from "react";

/** Minimum height of the PR Intent / Blast radius row, and the Blast radius height in one column. */
const BLAST_MIN_HEIGHT = 480;

export const s = {
  // Two columns of at least 340px; collapses to one column on narrow screens (no media query needed).
  briefRow: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
    gap: 16,
    // Both cards take the row height, so PR Intent and Blast radius always end level.
    alignItems: "stretch",
  } satisfies CSSProperties,
  // The Blast radius cell stretches to the row height set by the IntentCard but adds none of
  // its own (the card is absolutely positioned), so both cards end level and the map scrolls
  // inside. The row is at least BLAST_MIN_HEIGHT tall (a short IntentCard stretches to it);
  // in one column the cell is exactly that high.
  blastCell: { position: "relative", alignSelf: "stretch", minHeight: BLAST_MIN_HEIGHT, minWidth: 0 } satisfies CSSProperties,
  blastFill: { position: "absolute", inset: 0 } satisfies CSSProperties,
  // "Prior PRs" open: the card is back in the flow so its extra height grows the row.
  blastFlow: { position: "static" } satisfies CSSProperties,
  // A one-cell grid makes the IntentCard fill its cell; while Blast radius is grown the cell
  // keeps the collapsed row height instead of stretching with it.
  intentCell: { display: "grid", minWidth: 0 } satisfies CSSProperties,
  intentCellTop: { display: "grid", minWidth: 0, alignSelf: "start", minHeight: BLAST_MIN_HEIGHT } satisfies CSSProperties,
  // Left grid cell: the Intent card with the Risk areas card under it.
  leftColumn: { display: "flex", flexDirection: "column", gap: 16, minWidth: 0 } satisfies CSSProperties,
  descriptionBox: {
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
    padding: 18,
    fontSize: 14,
    color: "var(--text-secondary)",
    whiteSpace: "pre-wrap",
    lineHeight: 1.55,
  } satisfies CSSProperties,
} as const;
