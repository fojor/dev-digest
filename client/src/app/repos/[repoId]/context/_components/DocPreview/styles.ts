import type { CSSProperties } from "react";

export const s = {
  pane: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", minHeight: 0 } satisfies CSSProperties,
  head: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
    padding: "14px 24px",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  title: { fontSize: 14, fontWeight: 600, margin: 0, wordBreak: "break-all" } satisfies CSSProperties,
  tokens: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  usedBy: {
    marginLeft: "auto",
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontSize: 12,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  scroll: { flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden", padding: "28px 32px 48px" } satisfies CSSProperties,
  body: { maxWidth: 720, fontSize: 14, lineHeight: 1.65, overflowWrap: "anywhere" } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--warn)", margin: "0 0 16px" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;

/** Typographic hierarchy for the rendered Markdown (the shared primitive styles only
 *  inline text), scoped to `.pc-md` so no other Markdown on the site changes. */
export const MARKDOWN_CSS = `
.pc-md h1{font-size:24px;font-weight:700;letter-spacing:-0.02em;margin:0 0 28px;line-height:1.25}
.pc-md h2{font-size:17px;font-weight:600;margin:28px 0 10px;line-height:1.3}
.pc-md h3{font-size:15px;font-weight:600;margin:22px 0 8px}
.pc-md p{margin:0 0 12px;color:var(--text-secondary)}
.pc-md ul,.pc-md ol{margin:0 0 14px;padding-left:22px;color:var(--text-secondary)}
.pc-md li{margin:0 0 6px}
.pc-md pre{margin:0 0 14px;padding:12px 14px;border-radius:8px;background:var(--code-bg);overflow-x:auto;white-space:pre-wrap;overflow-wrap:anywhere}
.pc-md pre code{background:none!important;padding:0!important;border-radius:0!important;color:var(--text-secondary)!important}
.pc-md table{display:block;max-width:100%;overflow-x:auto;border-collapse:collapse;margin:0 0 14px}
.pc-md th,.pc-md td{border:1px solid var(--border);padding:6px 10px;text-align:left}
.pc-md blockquote{margin:0 0 12px;padding-left:14px;border-left:3px solid var(--border-strong)}
.pc-md hr{border:none;border-top:1px solid var(--border);margin:20px 0}
`;
