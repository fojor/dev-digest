import type { CSSProperties } from "react";

export const s = {
  body: { padding: "16px 24px", display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
  hint: { fontSize: 13, color: "var(--text-secondary)", margin: 0 } satisfies CSSProperties,
  row: { display: "flex", flexDirection: "column", gap: 4 } satisfies CSSProperties,
  rowLine: { display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  input: (bad: boolean): CSSProperties => ({
    flex: 1,
    padding: "8px 10px",
    borderRadius: 7,
    border: `1px solid ${bad ? "var(--crit)" : "var(--border-strong)"}`,
    background: "var(--bg-elevated)",
    color: "var(--text-primary)",
    fontSize: 13,
  }),
  error: { fontSize: 12, color: "var(--crit)" } satisfies CSSProperties,
  footer: { display: "flex", gap: 10, justifyContent: "flex-end" } satisfies CSSProperties,
} as const;
