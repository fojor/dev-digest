import type { CSSProperties } from "react";

export const s = {
  row: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
