import type { CSSProperties } from "react";

export const s = {
  panel: {
    width: 235,
    flexShrink: 0,
    display: "flex",
    flexDirection: "column",
    minHeight: 0,
    borderRight: "1px solid var(--border)",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  head: { padding: "16px 16px 8px" } satisfies CSSProperties,
  title: {
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: "var(--text-muted)",
    margin: 0,
  } satisfies CSSProperties,
  roots: { display: "flex", flexDirection: "column", gap: 2, marginTop: 4 } satisfies CSSProperties,
  root: { fontSize: 12, color: "var(--text-muted)", wordBreak: "break-all" } satisfies CSSProperties,
  toolbar: { display: "flex", alignItems: "center", gap: 4, padding: "4px 12px 10px" } satisfies CSSProperties,
  scroll: { flex: 1, minHeight: 0, overflowY: "auto", padding: "0 8px 8px" } satisfies CSSProperties,
  footer: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "12px 16px",
    borderTop: "1px solid var(--border)",
    fontSize: 11,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  dot: { width: 6, height: 6, borderRadius: "50%", background: "var(--ok)", flexShrink: 0 } satisfies CSSProperties,
} as const;
