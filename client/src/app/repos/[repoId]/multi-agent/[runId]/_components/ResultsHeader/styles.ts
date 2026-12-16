import type React from "react";

type S = React.CSSProperties;

export const s = {
  header: { display: "flex", flexDirection: "column", gap: 10 } as S,
  top: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 } as S,
  title: { fontSize: 22, fontWeight: 700, margin: 0, color: "var(--text-primary)" } as S,
  switch: { display: "inline-flex", padding: 2, borderRadius: 7, background: "var(--bg-hover)" } as S,
  switchBtn: (on: boolean): S => ({
    border: "none",
    borderRadius: 5,
    padding: "4px 12px",
    fontSize: 12.5,
    fontWeight: 600,
    cursor: "pointer",
    background: on ? "var(--bg-elevated)" : "transparent",
    color: on ? "var(--text-primary)" : "var(--text-muted)",
  }),
  sub: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 16, flexWrap: "wrap" } as S,
  prLine: { display: "flex", alignItems: "baseline", gap: 8, minWidth: 0 } as S,
  prNum: { fontSize: 13, color: "var(--text-muted)" } as S,
  prTitle: { fontSize: 14, fontWeight: 600, color: "var(--text-primary)" } as S,
  meta: { fontSize: 12.5, color: "var(--text-muted)" } as S,
};
