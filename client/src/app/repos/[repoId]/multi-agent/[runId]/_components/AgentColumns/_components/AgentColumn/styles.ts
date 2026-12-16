import type React from "react";

type S = React.CSSProperties;

export const s = {
  // Every border side is a longhand: only the top differs (status colour).
  column: (color: string): S => ({
    flex: "0 0 280px",
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    gap: 12,
    padding: 14,
    borderRadius: 8,
    background: "var(--bg-elevated)",
    borderTopWidth: 3,
    borderTopStyle: "solid",
    borderTopColor: color,
    borderRightWidth: 1,
    borderRightStyle: "solid",
    borderRightColor: "var(--border)",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "var(--border)",
    borderLeftWidth: 1,
    borderLeftStyle: "solid",
    borderLeftColor: "var(--border)",
  }),
  head: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 } as S,
  headMain: { minWidth: 0, display: "flex", flexDirection: "column", gap: 2 } as S,
  name: { fontWeight: 600, fontSize: 14, color: "var(--text-primary)", minWidth: 0 } as S,
  status: { fontSize: 12.5, fontWeight: 600 } as S,
  stats: { display: "flex", gap: 8, fontSize: 11.5, color: "var(--text-muted)" } as S,
  reason: { fontSize: 12.5, color: "var(--crit)", wordBreak: "break-word" } as S,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8, flex: 1 } as S,
  finding: { padding: "8px 10px", borderRadius: 6, background: "var(--bg-hover)", display: "flex", flexDirection: "column", gap: 3 } as S,
  findingTitle: { fontSize: 13, fontWeight: 600, color: "var(--text-primary)", wordBreak: "break-word" } as S,
  findingLoc: { fontSize: 11.5, color: "var(--text-muted)", wordBreak: "break-all" } as S,
  also: { fontSize: 11.5, color: "var(--text-secondary)" } as S,
  foot: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 } as S,
  traceBtn: { background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 12.5, color: "var(--accent)", fontWeight: 500 } as S,
  count: { fontSize: 12, color: "var(--text-muted)" } as S,
};
