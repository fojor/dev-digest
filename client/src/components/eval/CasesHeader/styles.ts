import type { CSSProperties } from "react";
import type { PassingTone } from "./helpers";

/** Co-located styles for CasesHeader. */
export const s = {
  casesHeader: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", margin: "0 0 12px" } satisfies CSSProperties,
  casesTitleInline: { fontSize: 16, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  /** Tinted "N / M passing" chip (screens 05, 07). */
  chip: (tone: PassingTone): CSSProperties => ({
    fontSize: 12,
    fontWeight: 600,
    borderRadius: 6,
    padding: "2px 8px",
    color: tone === "ok" ? "var(--ok)" : tone === "warn" ? "var(--warn)" : "var(--text-secondary)",
    background: tone === "ok" ? "var(--ok-bg)" : tone === "warn" ? "var(--warn-bg)" : "var(--bg-hover)",
  }),
  spacer: { flex: 1 } satisfies CSSProperties,
  link: { fontSize: 13, color: "var(--accent)", textDecoration: "none" } satisfies CSSProperties,
} as const;
