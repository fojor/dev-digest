import type { CSSProperties } from "react";

const header = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  width: "100%",
  padding: "5px 6px",
  borderRadius: 6,
  border: "none",
  background: "transparent",
  cursor: "pointer",
  textAlign: "left",
  color: "var(--text-primary)",
} satisfies CSSProperties;

const chevron = { color: "var(--text-muted)", transition: "transform .12s", flexShrink: 0 } satisfies CSSProperties;
const line = {
  position: "absolute",
  left: 8,
  top: 0,
  bottom: 0,
  width: 0,
  borderLeftWidth: 1,
  borderLeftStyle: "solid",
  borderLeftColor: "var(--border-strong)",
} satisfies CSSProperties;

export const s = {
  groups: { display: "flex", flexDirection: "column", gap: 2 } satisfies CSSProperties,
  header,
  headerOpen: { ...header, background: "var(--bg-hover)" } satisfies CSSProperties,
  chevron,
  chevronOpen: { ...chevron, transform: "rotate(90deg)" } satisfies CSSProperties,
  code: { color: "var(--accent)", flexShrink: 0 } satisfies CSSProperties,
  name: { fontSize: 12.5, fontWeight: 600 } satisfies CSSProperties,
  count: { marginLeft: "auto", fontSize: 11, color: "var(--text-muted)" } satisfies CSSProperties,
  body: { padding: "4px 0 8px 14px" } satisfies CSSProperties,
  callerRow: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    gap: 7,
    padding: "3px 0 3px 18px",
    fontSize: 12.5,
    minWidth: 0,
  } satisfies CSSProperties,
  line,
  lineLast: { ...line, bottom: "50%" } satisfies CSSProperties,
  tick: {
    position: "absolute",
    left: 8,
    top: "50%",
    width: 8,
    height: 0,
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: "var(--border-strong)",
  } satisfies CSSProperties,
  muted: { color: "var(--text-muted)", flexShrink: 0 } satisfies CSSProperties,
  callerName: { color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } satisfies CSSProperties,
  capped: { padding: "4px 0 0 18px", fontSize: 11.5, color: "var(--text-muted)" } satisfies CSSProperties,
  chips: { display: "flex", flexWrap: "wrap", gap: 6, padding: "8px 0 2px 18px" } satisfies CSSProperties,
  cronChips: { display: "flex", flexWrap: "wrap", gap: 6, padding: "6px 0 2px 18px" } satisfies CSSProperties,
} as const;
