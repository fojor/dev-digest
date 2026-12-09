import type { CSSProperties } from "react";

/** Co-located styles for the skill EvalsTab. */
export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 28 } satisfies CSSProperties,
  host: { display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  hostRow: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" } satisfies CSSProperties,
  hostLabel: { fontSize: 13, fontWeight: 600 } satisfies CSSProperties,
  select: {
    padding: "7px 10px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-base)",
    color: "var(--text-primary)",
    fontSize: 13,
    minWidth: 220,
  } satisfies CSSProperties,
  badge: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  hint: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  link: { fontSize: 13, color: "var(--accent)", textDecoration: "none" } satisfies CSSProperties,
  error: { fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
} as const;
