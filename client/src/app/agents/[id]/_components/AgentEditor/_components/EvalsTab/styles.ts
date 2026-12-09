import type { CSSProperties } from "react";

/** Co-located styles for the agent EvalsTab. */
export const s = {
  wrap: { maxWidth: 1060, display: "flex", flexDirection: "column", gap: 28 } satisfies CSSProperties,
  link: { fontSize: 13, color: "var(--accent)", textDecoration: "none" } satisfies CSSProperties,
} as const;
