import type { CSSProperties } from "react";

export const s = {
  page: { maxWidth: 1280, margin: "0 auto", padding: "40px 32px 48px" } satisfies CSSProperties,
  pageHeader: { display: "flex", alignItems: "flex-start", gap: 16, marginBottom: 24 } satisfies CSSProperties,
  title: { fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em", margin: 0 } satisfies CSSProperties,
  repoName: { color: "var(--accent-text)" } satisfies CSSProperties,
  subtitle: { fontSize: 14, color: "var(--text-secondary)", margin: "8px 0 0" } satisfies CSSProperties,
  headerActions: { marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  layout: { display: "grid", gridTemplateColumns: "220px minmax(0, 1fr)", gap: 32, alignItems: "start" } satisfies CSSProperties,
  content: { minWidth: 0 } satisfies CSSProperties,
  cards: { display: "flex", flexDirection: "column", gap: 20 } satisfies CSSProperties,
  empty: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
    gap: 12,
    padding: "48px 28px",
    border: "1px solid var(--border)",
    borderRadius: 12,
  } satisfies CSSProperties,
  emptyTitle: { fontSize: 18, fontWeight: 600, margin: 0 } satisfies CSSProperties,
  emptyBody: { fontSize: 14, color: "var(--text-secondary)", margin: 0, maxWidth: 520 } satisfies CSSProperties,
  loading: { display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
};
