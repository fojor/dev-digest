import type { CSSProperties } from "react";

export const s = {
  nav: { position: "sticky", top: 24, alignSelf: "start", minWidth: 200 } satisfies CSSProperties,
  label: {
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: "var(--text-muted)",
    margin: "0 0 12px",
  } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" } satisfies CSSProperties,
  item: (active: boolean): CSSProperties => ({
    display: "block",
    width: "100%",
    textAlign: "left",
    background: "none",
    border: "none",
    borderLeftWidth: 2,
    borderLeftStyle: "solid",
    borderLeftColor: active ? "var(--accent)" : "transparent",
    padding: "8px 14px",
    font: "inherit",
    fontSize: 14,
    color: active ? "var(--text-primary)" : "var(--text-secondary)",
    cursor: "pointer",
  }),
};
