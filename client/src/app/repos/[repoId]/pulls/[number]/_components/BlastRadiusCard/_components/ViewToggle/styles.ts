import type { CSSProperties } from "react";

const button = {
  padding: "3px 10px",
  fontSize: 11.5,
  fontWeight: 600,
  borderRadius: 5,
  border: "none",
  cursor: "pointer",
  textTransform: "capitalize",
  background: "transparent",
  color: "var(--text-muted)",
} satisfies CSSProperties;

export const s = {
  wrap: {
    display: "inline-flex",
    gap: 2,
    padding: 2,
    borderRadius: 7,
    background: "var(--bg-surface)",
    border: "1px solid var(--border)",
  } satisfies CSSProperties,
  button,
  active: { ...button, background: "var(--bg-elevated)", color: "var(--text-primary)" } satisfies CSSProperties,
} as const;
