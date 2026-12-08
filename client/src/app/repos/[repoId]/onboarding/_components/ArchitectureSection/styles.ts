import type { CSSProperties } from "react";

export const s = {
  body: { display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
  paragraphs: { display: "flex", flexDirection: "column", gap: 10, fontSize: 14, color: "var(--text-primary)" } satisfies CSSProperties,
  unavailable: { margin: 0, fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  /** Visually hidden, still read by screen readers. */
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    margin: -1,
    padding: 0,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
    borderWidth: 0,
  } satisfies CSSProperties,
};

/** The Markdown primitive styles inline code inline, so the path chip needs !important. */
export const PATH_CSS = `.dd-onboarding-paragraph code { font-family: var(--font-mono, ui-monospace, monospace) !important; color: var(--accent-text) !important; }`;
