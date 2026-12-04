import type { CSSProperties } from "react";

export const s = {
  card: {
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
    padding: 18,
    display: "flex",
    flexDirection: "column",
    gap: 0,
    minWidth: 0,
    height: "100%",
    boxSizing: "border-box",
    overflow: "hidden",
  } satisfies CSSProperties,
  // Only the symbol map (tree / graph / state text) scrolls; Prior PRs stay pinned below it.
  footer: { flexShrink: 0 } satisfies CSSProperties,
  // Prior PRs open: the card sizes to its content and the map keeps the height it had.
  cardGrown: { height: "auto" } satisfies CSSProperties,
  body: {
    flex: 1,
    minHeight: 0,
    overflowY: "auto",
    overscrollBehavior: "contain",
    marginRight: -10,
    paddingRight: 10,
  } satisfies CSSProperties,
  headerRow: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  notice: { fontSize: 13, color: "var(--text-secondary)", marginBottom: 10 } satisfies CSSProperties,
  actions: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" } satisfies CSSProperties,
  skeletons: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  statsRow: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16, marginBottom: 10 } satisfies CSSProperties,
  toggle: { marginLeft: "auto" } satisfies CSSProperties,
  divider: { height: 1, background: "var(--border)", margin: "16px 0" } satisfies CSSProperties,
} as const;
