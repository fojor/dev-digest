import type { CSSProperties } from "react";

export const s = {
  row: {
    padding: "12px 16px",
    borderRadius: 10,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  main: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  repo: { fontSize: 14, fontWeight: 600 } satisfies CSSProperties,
  spacer: { flex: 1 } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  rejected: { marginTop: 8, fontSize: 12.5, color: "var(--warn)" } satisfies CSSProperties,
} as const;
