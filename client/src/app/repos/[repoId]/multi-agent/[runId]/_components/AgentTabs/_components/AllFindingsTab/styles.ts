import type React from "react";

type S = React.CSSProperties;

export const s = {
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 } as S,
  empty: { fontSize: 13.5, color: "var(--text-muted)", margin: 0 } as S,
  row: { display: "flex", flexDirection: "column", gap: 8, padding: "12px 14px", borderRadius: 8, background: "var(--bg-elevated)", border: "1px solid var(--border)" } as S,
  head: { display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" } as S,
  sev: { fontSize: 11.5, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)" } as S,
  title: { fontSize: 14, fontWeight: 600, color: "var(--text-primary)", wordBreak: "break-word" } as S,
  loc: { fontSize: 12, color: "var(--text-muted)", wordBreak: "break-all" } as S,
  agents: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } as S,
  foundBy: { fontSize: 12, color: "var(--text-muted)" } as S,
  agentBtn: (on: boolean): S => ({
    border: "1px solid " + (on ? "var(--accent)" : "var(--border-strong)"),
    background: on ? "var(--accent-bg)" : "transparent",
    color: "var(--text-primary)",
    borderRadius: 99,
    padding: "2px 10px",
    fontSize: 12.5,
    cursor: "pointer",
  }),
};
