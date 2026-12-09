import type { CSSProperties } from "react";

export const s = {
  banner: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
    padding: "12px 16px",
    border: "1px solid var(--warn, #f59e0b)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
    fontSize: 14,
  } satisfies CSSProperties,
  icon: { color: "var(--warn, #f59e0b)", flexShrink: 0 } satisfies CSSProperties,
  text: { flex: 1, minWidth: 220, display: "flex", flexDirection: "column", gap: 2 } satisfies CSSProperties,
  strong: { fontWeight: 700 } satisfies CSSProperties,
  muted: { color: "var(--text-muted)" } satisfies CSSProperties,
};
