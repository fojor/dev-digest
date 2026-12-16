import type React from "react";

type S = React.CSSProperties;

export const s = {
  card: (color: string): S => ({
    display: "flex",
    alignItems: "center",
    gap: 16,
    padding: 16,
    borderRadius: 8,
    background: "var(--bg-elevated)",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: "var(--border)",
    borderRightWidth: 1,
    borderRightStyle: "solid",
    borderRightColor: "var(--border)",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "var(--border)",
    borderLeftWidth: 3,
    borderLeftStyle: "solid",
    borderLeftColor: color,
  }),
  main: { flex: 1, minWidth: 0 } as S,
  name: { fontWeight: 600, fontSize: 15, color: "var(--text-primary)" } as S,
  status: { fontSize: 12.5, fontWeight: 600, marginTop: 2 } as S,
  summary: { fontSize: 13.5, color: "var(--text-secondary)", margin: "6px 0 0", wordBreak: "break-word" } as S,
  side: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 } as S,
  traceBtn: { background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 12.5, color: "var(--accent)", fontWeight: 500 } as S,
  stat: { fontSize: 11.5, color: "var(--text-muted)" } as S,
};
