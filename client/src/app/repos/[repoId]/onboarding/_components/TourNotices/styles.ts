import type { CSSProperties } from "react";

export const s = {
  stack: { display: "flex", flexDirection: "column", gap: 12, marginBottom: 20 } satisfies CSSProperties,
  notice: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "12px 16px",
    border: "1px solid var(--border)",
    borderRadius: 10,
    background: "var(--bg-surface)",
    fontSize: 14,
  } satisfies CSSProperties,
  text: { flex: 1, margin: 0 } satisfies CSSProperties,
  link: { color: "var(--accent-text)", marginLeft: 6 } satisfies CSSProperties,
};
