/* OutsideDiffFindings — footer block of a file card for findings whose line is
   not a rendered new-side line of the patch (so nothing is silently dropped). */
import React from "react";
import { cs } from "../comments";
import type { DiffFinding } from "../findings";

export function OutsideDiffFindings({
  title,
  items,
  render,
}: {
  /** Already-translated block title (the caller owns the namespace). */
  title: string;
  items: DiffFinding[];
  render: (f: DiffFinding) => React.ReactNode;
}) {
  if (items.length === 0) return null;
  return (
    <div style={cs.outdatedWrap} data-testid="outside-diff-findings">
      <span style={cs.outdatedTitle}>{title}</span>
      {items.map((f) => (
        <React.Fragment key={f.id}>{render(f)}</React.Fragment>
      ))}
    </div>
  );
}
