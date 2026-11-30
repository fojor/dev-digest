import type { CSSProperties } from "react";

export const s = {
  root: {
    display: "inline-flex",
    padding: 2,
    gap: 2,
    borderRadius: 7,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  option: (active: boolean): CSSProperties => ({
    padding: "4px 12px",
    borderRadius: 5,
    border: "none",
    cursor: active ? "default" : "pointer",
    font: "inherit",
    fontSize: 12,
    fontWeight: active ? 600 : 500,
    color: active ? "var(--text-primary)" : "var(--text-muted)",
    background: active ? "var(--bg-elevated)" : "transparent",
  }),
};
