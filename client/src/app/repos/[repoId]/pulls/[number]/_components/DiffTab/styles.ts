import type { CSSProperties } from "react";

export const s = {
  headRight: { display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  groups: { display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
} as const;
