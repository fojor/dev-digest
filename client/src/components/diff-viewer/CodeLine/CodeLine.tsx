/* CodeLine — one rendered diff line: gutter number, +/- sign, text, plus the
   hover "+" affordance, any anchored comment threads, and an inline composer. */
"use client";

import React from "react";
import { commentTargetFor, type CommentThread, type DiffCommentApi, cs } from "../comments";
import { type Line } from "../helpers";
import { strongestActive, type DiffFinding, type DiffFindingsApi } from "../findings";
import { SEV } from "@devdigest/ui";
import { s, focusedRow, lineRowFor, lineSignFor, findingBar, findingLabel, findingRail } from "../styles";
import { CommentThreadView } from "../CommentThreadView";
import { InlineComposer } from "../InlineComposer";

export function CodeLine({
  ln,
  path,
  threads,
  commenting,
  findings,
  findingsApi,
  addCommentLabel,
  highlighted,
  scrollMarginTop = 0,
}: {
  ln: Line;
  path: string;
  threads: CommentThread[];
  commenting?: DiffCommentApi;
  /** Findings anchored to this line (new side). */
  findings?: DiffFinding[];
  findingsApi?: DiffFindingsApi;
  /** Already-translated title/aria-label for the hover "+" button (the caller owns the namespace). */
  addCommentLabel: string;
  /** This is the deep-linked line: tint it and mark it `data-focused`. */
  highlighted?: boolean;
  /** Offset kept above the line when it is scrolled into view. */
  scrollMarginTop?: number;
}) {
  const [hover, setHover] = React.useState(false);
  const [composing, setComposing] = React.useState(false);

  if (ln.kind === "hunk") {
    return (
      <div className="mono" style={s.hunk}>
        {ln.text}
      </div>
    );
  }

  const sign = ln.kind === "add" ? "+" : ln.kind === "del" ? "−" : "";
  const target = commenting?.canComment ? commentTargetFor(ln) : null;
  const showAdd = hover && !!target && !composing;
  const severity = strongestActive(findings);

  return (
    <div
      style={cs.rowWrap}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div
        style={highlighted ? { ...lineRowFor(ln.kind), ...focusedRow(scrollMarginTop) } : lineRowFor(ln.kind)}
        data-focused={highlighted ? "true" : undefined}
      >
        {severity && <span aria-hidden data-testid="line-finding-bar" style={findingBar(SEV[severity].c)} />}
        <span className="mono tnum" style={{ ...s.lineNo, position: "relative" }}>
          {showAdd && target && (
            <button
              type="button"
              title={addCommentLabel}
              aria-label={addCommentLabel}
              onClick={() => setComposing(true)}
              style={cs.addBtn}
            >
              +
            </button>
          )}
          {ln.newNo ?? ln.oldNo ?? ""}
        </span>
        <span className="mono" style={lineSignFor(ln.kind)}>
          {sign}
        </span>
        <span className="mono" style={s.lineText}>
          {ln.text || " "}
        </span>
        {severity && findingsApi && (
          <span className="mono" data-testid="line-finding-label" style={findingLabel(SEV[severity].c)}>
            {findingsApi.severityLabels[severity]}
          </span>
        )}
      </div>

      {findingsApi && findingsApi.show && findings && findings.length > 0 && (
        <div style={findingRail}>
          {findings.map((f) => (
            <React.Fragment key={f.id}>{findingsApi.renderFinding(f)}</React.Fragment>
          ))}
        </div>
      )}

      {commenting &&
        commenting.showComments &&
        threads.map((th) => (
          <CommentThreadView key={th.rootId} thread={th} commenting={commenting} path={path} />
        ))}

      {commenting && composing && target && (
        <InlineComposer
          commenting={commenting}
          path={path}
          line={target.line}
          side={target.side}
          onClose={() => setComposing(false)}
        />
      )}
    </div>
  );
}
