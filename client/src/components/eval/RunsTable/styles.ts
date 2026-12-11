import type { CSSProperties } from "react";

const cell: CSSProperties = { padding: "10px 12px", textAlign: "left", verticalAlign: "middle", whiteSpace: "nowrap" };

export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  toolbar: { display: "flex", alignItems: "center", gap: 12, minHeight: 32, flexWrap: "wrap" } satisfies CSSProperties,
  title: {
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    margin: 0,
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: "0.07em",
    textTransform: "uppercase",
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  spacer: { flex: 1 } satisfies CSSProperties,
  version: { color: "var(--accent)" } satisfies CSSProperties,
  muted: { color: "var(--text-muted)", fontSize: 13 } satisfies CSSProperties,
  scroll: { overflowX: "auto", border: "1px solid var(--border)", borderRadius: 8 } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } satisfies CSSProperties,
  th: {
    ...cell,
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: "var(--text-muted)",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  td: { ...cell, borderBottom: "1px solid var(--border)" } satisfies CSSProperties,
  status: { display: "inline-flex", alignItems: "center", gap: 6 } satisfies CSSProperties,
  bar: { display: "inline-flex", alignItems: "center", gap: 8, minWidth: 96 } satisfies CSSProperties,
  barTrack: { width: 56 } satisfies CSSProperties,
  singleCase: { color: "var(--text-secondary)", fontStyle: "italic" } satisfies CSSProperties,
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
};
