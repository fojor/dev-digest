import type { CSSProperties } from "react";

export const s = {
  title: { margin: "0 0 12px", fontSize: 14, fontWeight: 700 } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 } satisfies CSSProperties,
  item: {
    display: "flex",
    alignItems: "center",
    gap: 14,
    padding: "8px 12px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    fontSize: 13,
  } satisfies CSSProperties,
  repo: { fontWeight: 600 } satisfies CSSProperties,
  spacer: { flex: 1 } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
