/** Pure geometry for the eval sparkline. */

type Scale = { x: (i: number) => number; y: (v: number) => number };

function scaleOf(values: readonly (number | null)[], w: number, h: number): Scale | null {
  const defined = values.filter((v): v is number => v != null);
  if (defined.length === 0) return null;
  const min = Math.min(...defined);
  const span = Math.max(...defined) - min;
  const n = values.length;
  return {
    x: (i) => (n === 1 ? w / 2 : (i / (n - 1)) * w),
    y: (v) => (span === 0 ? h / 2 : h - ((v - min) / span) * h),
  };
}

/**
 * SVG path of a value series scaled to `w` × `h`. `null` values are skipped and break the line
 * (a gap, never a zero). Returns "" when there is no value. Higher values are drawn higher.
 */
export function sparkPath(values: readonly (number | null)[], w: number, h: number): string {
  const scale = scaleOf(values, w, h);
  if (!scale) return "";
  let d = "";
  let pen = false;
  values.forEach((v, i) => {
    if (v == null) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${scale.x(i).toFixed(1)} ${scale.y(v).toFixed(1)} `;
    pen = true;
  });
  return d.trim();
}

/** Position of the last defined value (for the end dot), or null. */
export function lastPoint(
  values: readonly (number | null)[],
  w: number,
  h: number,
): { x: number; y: number } | null {
  const scale = scaleOf(values, w, h);
  if (!scale) return null;
  for (let i = values.length - 1; i >= 0; i--) {
    const v = values[i];
    if (v != null) return { x: scale.x(i), y: scale.y(v) };
  }
  return null;
}
