import type { CSSProperties } from "react";

export const s = {
  row: { display: "flex", gap: 16, flexWrap: "wrap" } satisfies CSSProperties,
  card: {
    flex: "1 1 220px",
    background: "var(--bg-elevated)",
    border: "1px solid var(--border)",
    borderRadius: 9,
    padding: 18,
  } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", justifyContent: "space-between" } satisfies CSSProperties,
  label: {
    fontSize: 12,
    fontWeight: 600,
    color: "var(--text-muted)",
    letterSpacing: "0.03em",
  } satisfies CSSProperties,
  valueRow: { display: "flex", alignItems: "baseline", gap: 10, marginTop: 12, flexWrap: "wrap" } satisfies CSSProperties,
  value: { fontSize: 32, fontWeight: 700, letterSpacing: "-0.02em" } satisfies CSSProperties,
  delta: { display: "inline-flex", alignItems: "center", gap: 2, fontSize: 13, fontWeight: 600 } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  facts: {
    display: "flex",
    gap: 18,
    flexWrap: "wrap",
    marginTop: 12,
    fontSize: 12.5,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
};
