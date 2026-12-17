import type { CSSProperties } from "react";

export const s = {
  header: { display: "flex", alignItems: "center", gap: 12, marginBottom: 18, flexWrap: "wrap" } satisfies CSSProperties,
  heading: { margin: 0, fontSize: 18, fontWeight: 700 } satisfies CSSProperties,
  spacer: { flex: 1 } satisfies CSSProperties,
  list: { display: "grid", gap: 10, listStyle: "none", margin: 0, padding: 0 } satisfies CSSProperties,
  addRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    width: "100%",
    padding: 14,
    borderRadius: 10,
    border: "1px dashed var(--border-strong)",
    color: "var(--text-secondary)",
    fontSize: 14,
  } satisfies CSSProperties,
  failOn: { display: "flex", alignItems: "center", gap: 12, margin: "22px 0", maxWidth: 420 } satisfies CSSProperties,
  failOnLabel: { fontSize: 13, fontWeight: 600, whiteSpace: "nowrap" } satisfies CSSProperties,
  failOnSelect: { flex: 1 } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
