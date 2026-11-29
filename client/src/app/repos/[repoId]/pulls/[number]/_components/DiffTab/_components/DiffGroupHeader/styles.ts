import type { CSSProperties } from "react";

export const s = {
  root: (top: number): CSSProperties => ({
    position: "sticky",
    top,
    // Below the PR header (zIndex 5) so the two never fight.
    zIndex: 4,
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "8px 2px",
    marginBottom: 8,
    background: "var(--bg-primary)",
    borderBottom: "1px solid var(--border)",
  }),
  // The toggle takes the free width so the whole left side is clickable.
  toggle: {
    flex: 1,
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: 0,
    border: "none",
    background: "transparent",
    cursor: "pointer",
    textAlign: "left",
    font: "inherit",
  } satisfies CSSProperties,
  chevron: (open: boolean): CSSProperties => ({
    color: "var(--text-muted)",
    transform: open ? "rotate(90deg)" : "none",
    transition: "transform .12s",
    flexShrink: 0,
  }),
  marker: (color: string): CSSProperties => ({
    width: 8,
    height: 8,
    borderRadius: 2,
    background: color,
    flexShrink: 0,
  }),
  label: { fontSize: 13, fontWeight: 600, color: "var(--text-primary)" } satisfies CSSProperties,
  findings: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    fontSize: 12,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  dot: { width: 8, height: 8, borderRadius: "50%", background: "var(--crit)" } satisfies CSSProperties,
  count: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
};
