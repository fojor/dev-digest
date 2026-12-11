import React from "react";
import { lastPoint, sparkPath } from "./helpers";

/** Inline-SVG trend line over a value series; `null` values leave a gap. Renders nothing without a value. */
export function Sparkline({
  values,
  color = "var(--accent)",
  w = 72,
  h = 22,
  label,
}: {
  values: readonly (number | null)[];
  color?: string;
  w?: number;
  h?: number;
  /** Accessible name; the sparkline is decorative (aria-hidden) when omitted. */
  label?: string;
}) {
  const d = sparkPath(values, w, h);
  if (!d) return null;
  const end = lastPoint(values, w, h);
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ overflow: "visible", flexShrink: 0 }}
    >
      <path d={d} fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      {end && <circle cx={end.x} cy={end.y} r={2.2} fill={color} />}
    </svg>
  );
}
