import type { CSSProperties } from "react";

const header = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  width: "100%",
  padding: "9px 12px",
  border: "none",
  background: "transparent",
  cursor: "pointer",
  textAlign: "left",
  color: "var(--text-primary)",
} satisfies CSSProperties;

const chevron = { color: "var(--text-muted)", transition: "transform .15s", marginLeft: "auto" } satisfies CSSProperties;

const row = {
  display: "flex",
  gap: 12,
  padding: "10px 14px",
  borderTopWidth: 0,
  borderRightWidth: 0,
  borderLeftWidth: 0,
  borderBottomWidth: 1,
  borderStyle: "solid",
  borderColor: "var(--border)",
} satisfies CSSProperties;

export const s = {
  wrap: { border: "1px solid var(--border)", borderRadius: 7, overflow: "hidden" } satisfies CSSProperties,
  header,
  headerOpen: { ...header, background: "var(--bg-surface)" } satisfies CSSProperties,
  title: { fontSize: 12.5, fontWeight: 600 } satisfies CSSProperties,
  chevron,
  chevronOpen: { ...chevron, transform: "rotate(180deg)" } satisfies CSSProperties,
  // Opening the list grows the Blast radius card by its height (the symbol map keeps its size),
  // at most by the map's own height (maxListHeight) — longer lists scroll.
  body: {
    padding: "4px 0",
    borderTopWidth: 1,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderLeftWidth: 0,
    borderStyle: "solid",
    borderColor: "var(--border)",
  } satisfies CSSProperties,
  bodyCapped: { overflowY: "auto", overscrollBehavior: "contain" } satisfies CSSProperties,
  message: { padding: "8px 14px", fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  row,
  rowLast: { ...row, borderBottomWidth: 0 } satisfies CSSProperties,
  rail: { display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 5 } satisfies CSSProperties,
  dot: {
    width: 8,
    height: 8,
    borderRadius: 99,
    background: "var(--text-muted)",
    border: "2px solid var(--bg-elevated)",
    flexShrink: 0,
  } satisfies CSSProperties,
  line: { flex: 1, width: 1, background: "var(--border)", marginTop: 2 } satisfies CSSProperties,
  content: { minWidth: 0, flex: 1 } satisfies CSSProperties,
  titleRow: { display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" } satisfies CSSProperties,
  prTitle: { fontSize: 13, fontWeight: 600, color: "var(--text-primary)" } satisfies CSSProperties,
  meta: { display: "flex", alignItems: "center", gap: 6, margin: "4px 0 6px", fontSize: 11.5, color: "var(--text-muted)" } satisfies CSSProperties,
  notes: { fontSize: 12.5, lineHeight: 1.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  code: { fontSize: 11.5, padding: "1px 4px", borderRadius: 4, background: "var(--bg-hover)" } satisfies CSSProperties,
  bold: { fontWeight: 650, color: "var(--text-primary)" } satisfies CSSProperties,
} as const;
