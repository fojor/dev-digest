import type { CSSProperties } from "react";

const card = {
  display: "block",
  width: "100%",
  textAlign: "left",
  padding: 18,
  borderRadius: 10,
  border: "1px solid var(--border-strong)",
  background: "var(--bg-surface)",
  color: "var(--text-primary)",
} satisfies CSSProperties;

export const s = {
  options: { display: "grid", gap: 14, marginBottom: 16 } satisfies CSSProperties,
  card,
  cardActive: { ...card, border: "1px solid var(--accent)", background: "var(--accent-bg)" } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  title: { flex: 1, fontSize: 15, fontWeight: 600 } satisfies CSSProperties,
  body: { fontSize: 13, color: "var(--text-secondary)", marginTop: 6 } satisfies CSSProperties,
  warn: {
    fontSize: 13,
    padding: "10px 12px",
    borderRadius: 7,
    border: "1px solid var(--warn)",
    background: "var(--warn-bg)",
    marginBottom: 16,
  } satisfies CSSProperties,
  error: {
    display: "grid",
    gap: 10,
    justifyItems: "start",
    fontSize: 13,
    padding: "10px 12px",
    borderRadius: 7,
    border: "1px solid var(--crit)",
    marginBottom: 12,
  } satisfies CSSProperties,
  ok: { fontSize: 14, padding: "10px 0", color: "var(--ok)" } satisfies CSSProperties,
} as const;
