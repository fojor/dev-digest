import type { CSSProperties } from "react";

export const s = {
  cards: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 24 } satisfies CSSProperties,
  card: {
    textAlign: "left",
    padding: 18,
    borderRadius: 10,
    border: "1px solid var(--accent)",
    background: "var(--accent-bg)",
    color: "var(--text-primary)",
  } satisfies CSSProperties,
  cardHead: { display: "flex", alignItems: "center", gap: 10, marginBottom: 10 } satisfies CSSProperties,
  cardTitle: { flex: 1, fontSize: 15, fontWeight: 600 } satisfies CSSProperties,
  cardDesc: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)", marginBottom: 12 } satisfies CSSProperties,
  warn: {
    fontSize: 13,
    padding: "10px 12px",
    borderRadius: 7,
    border: "1px solid var(--warn)",
    background: "var(--warn-bg)",
    color: "var(--text-primary)",
    marginBottom: 12,
  } satisfies CSSProperties,
} as const;
