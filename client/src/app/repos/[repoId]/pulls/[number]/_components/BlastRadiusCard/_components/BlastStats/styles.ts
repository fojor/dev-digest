import type { CSSProperties } from "react";

export const s = {
  item: { display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  icon: { color: "var(--text-muted)" } satisfies CSSProperties,
  num: { fontWeight: 650, color: "var(--text-primary)" } satisfies CSSProperties,
} as const;
