import type { CSSProperties } from "react";

export const s = {
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "12px 16px",
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  main: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 } satisfies CSSProperties,
  name: { fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" } satisfies CSSProperties,
  sub: { fontSize: 12.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  chip: {
    fontSize: 12,
    padding: "3px 10px",
    borderRadius: 6,
    background: "var(--bg-hover)",
    color: "var(--text-secondary)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  actions: { display: "flex", alignItems: "center", gap: 2 } satisfies CSSProperties,
  notice: { fontSize: 13, color: "var(--warn, #f59e0b)", margin: "0 0 8px" } satisfies CSSProperties,
  dialogBody: { padding: 24, fontSize: 14, lineHeight: 1.5 } satisfies CSSProperties,
  dialogFooter: { display: "flex", justifyContent: "flex-end", gap: 10 } satisfies CSSProperties,
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  empty:{ fontSize: 14, color: "var(--text-muted)", padding: "16px 0" } satisfies CSSProperties,
};
