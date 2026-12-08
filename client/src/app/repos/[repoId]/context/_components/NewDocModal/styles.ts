import type { CSSProperties } from "react";

export const s = {
  body: { padding: "16px 24px", display: "flex", flexDirection: "column", gap: 4 } satisfies CSSProperties,
  textarea: {
    width: "100%",
    minHeight: 220,
    padding: "10px 12px",
    borderRadius: 7,
    border: "1px solid var(--border-strong)",
    background: "var(--bg-elevated)",
    color: "var(--text-primary)",
    fontSize: 13,
    resize: "vertical",
  } satisfies CSSProperties,
  error: { fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)", margin: 0 } satisfies CSSProperties,
  footer: { display: "flex", gap: 10, justifyContent: "flex-end" } satisfies CSSProperties,
} as const;
