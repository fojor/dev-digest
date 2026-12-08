import type { CSSProperties } from "react";

export const s = {
  card: {
    background: "var(--bg-surface)",
    border: "1px solid var(--border)",
    borderRadius: 12,
    padding: 20,
    scrollMarginTop: 16,
  } satisfies CSSProperties,
  heading: { margin: 0, fontSize: 16, fontWeight: 600 } satisfies CSSProperties,
  header: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    width: "100%",
    background: "none",
    border: "none",
    padding: 0,
    color: "inherit",
    font: "inherit",
    cursor: "pointer",
    textAlign: "left",
  } satisfies CSSProperties,
  iconBox: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: 32,
    height: 32,
    borderRadius: 8,
    background: "var(--bg-elevated)",
    color: "var(--accent-text)",
  } satisfies CSSProperties,
  title: { flex: 1, fontSize: 16, fontWeight: 600 } satisfies CSSProperties,
  chevron: (open: boolean): CSSProperties => ({
    color: "var(--text-muted)",
    transform: open ? "rotate(180deg)" : "none",
    transition: "transform .12s",
  }),
  body: { marginTop: 16 } satisfies CSSProperties,
  failed: { margin: 0, fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
};
