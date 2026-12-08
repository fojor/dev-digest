import type { CSSProperties } from "react";

export const s = {
  tree: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  folder: { display: "flex", flexDirection: "column", gap: 4 } satisfies CSSProperties,
  folderName: { fontSize: 11, fontWeight: 600, color: "var(--text-muted)", padding: "4px 8px 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 2 } satisfies CSSProperties,
  item: (selected: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    minWidth: 0,
    textAlign: "left",
    padding: "6px 8px",
    borderRadius: 6,
    border: "1px solid transparent",
    background: selected ? "var(--bg-hover)" : "transparent",
    color: "var(--text-primary)",
    fontSize: 12.5,
    cursor: "pointer",
  }),
  icon: { flexShrink: 0, color: "var(--text-muted)" } satisfies CSSProperties,
  name: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "left" } satisfies CSSProperties,
  meta: { fontSize: 12, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
} as const;
