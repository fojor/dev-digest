import type { CSSProperties } from "react";

export const s = {
  scroll: { overflowX: "auto" } satisfies CSSProperties,
  empty: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  legend: {
    display: "flex",
    flexWrap: "wrap",
    gap: 14,
    marginTop: 8,
    fontSize: 11,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  legendItem: { display: "inline-flex", alignItems: "center", gap: 5 } satisfies CSSProperties,
  dotChanged: { color: "var(--accent)" } satisfies CSSProperties,
  dotCallers: { color: "var(--border-strong)" } satisfies CSSProperties,
  dotEndpoints: { color: "var(--accent)" } satisfies CSSProperties,
  text: { fontSize: 11, fill: "var(--text-primary)" } satisfies CSSProperties,
  textMuted: { fontSize: 11, fill: "var(--text-muted)" } satisfies CSSProperties,
} as const;
