import type { CSSProperties } from "react";

export const s = {
  body: { padding: "16px 24px", display: "flex", flexDirection: "column", gap: 4 } satisfies CSSProperties,
  results: { listStyle: "none", margin: "8px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 4, fontSize: 13 } satisfies CSSProperties,
  error: { color: "var(--crit)" } satisfies CSSProperties,
  ok: { color: "var(--ok)" } satisfies CSSProperties,
  muted: { color: "var(--text-muted)" } satisfies CSSProperties,
  footer: { display: "flex", gap: 10, justifyContent: "flex-end" } satisfies CSSProperties,
} as const;
