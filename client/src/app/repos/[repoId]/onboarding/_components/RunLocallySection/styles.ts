import type { CSSProperties } from "react";

export const s = {
  hint: { margin: "0 0 12px", fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "10px 14px",
    background: "var(--bg-base, var(--bg-elevated))",
    border: "1px solid var(--border)",
    borderRadius: 8,
  } satisfies CSSProperties,
  number: { flex: "none", width: 16, fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  text: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 } satisfies CSSProperties,
  command: { fontSize: 13, wordBreak: "break-all" } satisfies CSSProperties,
  source: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  empty: { margin: 0, fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
};
