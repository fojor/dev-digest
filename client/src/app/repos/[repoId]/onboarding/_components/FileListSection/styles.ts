import type { CSSProperties } from "react";

export const s = {
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "12px 14px",
    background: "var(--bg-elevated)",
    borderRadius: 8,
  } satisfies CSSProperties,
  number: {
    flex: "none",
    width: 24,
    height: 24,
    borderRadius: 12,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 12,
    fontWeight: 600,
    background: "var(--bg-surface)",
    color: "var(--accent-text)",
  } satisfies CSSProperties,
  icon: { flex: "none", color: "var(--text-muted)" } satisfies CSSProperties,
  text: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 1.5 } satisfies CSSProperties,
  path: { wordBreak: "break-all" } satisfies CSSProperties,
  reason: { color: "var(--text-secondary)" } satisfies CSSProperties,
  code: { color: "var(--accent-text)", fontSize: 12.5 } satisfies CSSProperties,
  empty: { margin: 0, fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
};
