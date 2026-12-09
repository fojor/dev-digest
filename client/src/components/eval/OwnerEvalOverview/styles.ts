import type { CSSProperties } from "react";

export const s = {
  root: { display: "flex", flexDirection: "column", gap: 20 } satisfies CSSProperties,
  // flex-end: the switcher, config label and Run eval line up with the header's last line (screen 03).
  top: { display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  grow: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  config: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  error: { fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
  confirmBody: { padding: "18px 24px", fontSize: 14, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  confirmFooter: { display: "flex", justifyContent: "flex-end", gap: 8 } satisfies CSSProperties,
};
