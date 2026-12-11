import type { CSSProperties } from "react";

export const s = {
  page: { padding: "28px 32px", maxWidth: 1240 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  headerText: { display: "flex", flexDirection: "column", gap: 10, minWidth: 0 } satisfies CSSProperties,
  subtitle: { margin: 0, fontSize: 14, color: "var(--text-secondary)" } satisfies CSSProperties,
  back: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" } satisfies CSSProperties,
  titleRow: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  title: { fontSize: 26, fontWeight: 600, margin: 0 } satisfies CSSProperties,
  model: { fontSize: 12, color: "var(--text-muted)", border: "1px solid var(--border)", borderRadius: 4, padding: "1px 6px" } satisfies CSSProperties,
  switcher: { minWidth: 200 } satisfies CSSProperties,
};
