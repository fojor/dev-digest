import type { CSSProperties } from "react";

/** Height below the 52px top bar (+1px border) so each panel scrolls on its own. */
export const s = {
  page: { display: "flex", height: "calc(100vh - 53px)", minHeight: 0, overflow: "hidden" } satisfies CSSProperties,
  fill: { flex: 1, minWidth: 0, overflowY: "auto", padding: "32px" } satisfies CSSProperties,
  notReady: { padding: "40px 0", textAlign: "center", color: "var(--text-secondary)" } satisfies CSSProperties,
  right: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", minHeight: 0 } satisfies CSSProperties,
} as const;
