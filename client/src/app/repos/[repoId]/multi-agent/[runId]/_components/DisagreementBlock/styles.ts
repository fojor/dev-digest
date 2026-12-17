import type React from "react";

type S = React.CSSProperties;

export const s = {
  block: { display: "flex", flexDirection: "column", gap: 12 } as S,
  head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 } as S,
  title: { fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", color: "var(--text-muted)", margin: 0 } as S,
  toggle: { display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text-secondary)", cursor: "pointer" } as S,
  note: { fontSize: 13.5, color: "var(--text-muted)", margin: 0 } as S,
  rows: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 } as S,
  row: { borderRadius: 8, background: "var(--bg-elevated)", border: "1px solid var(--border)", overflow: "hidden" } as S,
  rowHead: { display: "flex", alignItems: "baseline", gap: 10, padding: "10px 14px", flexWrap: "wrap", borderBottom: "1px solid var(--border)" } as S,
  loc: { fontSize: 12.5, color: "var(--text-secondary)", wordBreak: "break-all" } as S,
  issueTitle: { fontSize: 13.5, fontWeight: 600, color: "var(--text-primary)", wordBreak: "break-word" } as S,
  cells: { display: "flex", flexWrap: "wrap" } as S,
  cell: { flex: "1 1 200px", minWidth: 0, padding: "10px 14px", display: "flex", flexDirection: "column", gap: 4 } as S,
  agent: { fontSize: 12.5, color: "var(--text-secondary)", minWidth: 0 } as S,
  verdict: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, textTransform: "uppercase", color: "var(--text-primary)" } as S,
  dot: (color: string): S => ({ width: 7, height: 7, borderRadius: 99, background: color, flexShrink: 0 }),
};
