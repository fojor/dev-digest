import type { CSSProperties } from "react";

/** Co-located styles for ContextDocList. */
export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  top: { display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 0 } satisfies CSSProperties,
  filter: {
    width: 260,
    padding: "7px 10px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-base)",
    color: "var(--text-primary)",
    fontSize: 13,
  } satisfies CSSProperties,
  hint: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 8, listStyle: "none", padding: 0, margin: 0 } satisfies CSSProperties,
  row: (dragging: boolean, over: boolean, attached: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 14,
    padding: "10px 16px",
    borderRadius: 10,
    background: attached ? "var(--bg-elevated)" : "var(--bg-surface)",
    borderTop: `1px solid ${over ? "var(--accent)" : "var(--border)"}`,
    borderRight: "1px solid var(--border)",
    borderBottom: "1px solid var(--border)",
    borderLeft: "1px solid var(--border)",
    opacity: dragging ? 0.5 : 1,
  }),
  handle: (enabled: boolean): CSSProperties => ({
    display: "inline-flex",
    color: "var(--text-muted)",
    cursor: enabled ? "grab" : "default",
    opacity: enabled ? 1 : 0.35,
    background: "none",
    border: "none",
    padding: 2,
  }),
  readOnly: { opacity: 0.7, pointerEvents: "none" } satisfies CSSProperties,
  pathWrap: { display: "inline-flex", alignItems: "baseline", gap: 10, minWidth: 0 } satisfies CSSProperties,
  name: { fontSize: 13, fontWeight: 700, color: "var(--text-primary)", wordBreak: "break-all" } satisfies CSSProperties,
  folder: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  type: (type: string): CSSProperties => ({
    fontSize: 12,
    fontWeight: 600,
    color:
      type === "specs"
        ? "var(--accent-text)"
        : type === "docs"
          ? "var(--ok)"
          : type === "insights"
            ? "var(--warn)"
            : "var(--text-muted)",
  }),
  tokens: { fontSize: 12, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
  previewBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "4px 10px",
    borderRadius: 6,
    border: "1px solid var(--border)",
    background: "transparent",
    color: "var(--text-secondary)",
    fontSize: 12,
    lineHeight: 1,
    whiteSpace: "nowrap",
    cursor: "pointer",
  } satisfies CSSProperties,
  right: { marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  muted: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  warn: { fontSize: 12, color: "var(--warn)" } satisfies CSSProperties,
  previewBody: { padding: "16px 24px", fontSize: 14 } satisfies CSSProperties,
} as const;
