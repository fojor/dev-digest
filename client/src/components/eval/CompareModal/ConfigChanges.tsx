"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalRunConfig } from "@devdigest/shared";
import { configChanges, configParts, hasChanges, lineDiff, type DiffLine } from "./helpers";
import { s } from "./styles";

const SIGN: Record<DiffLine["kind"], string> = { add: "+ ", del: "- ", same: "  " };
const LINE_STYLE = { add: s.diffAdd, del: s.diffDel, same: s.diffSame } as const;

/** Plain-text line diff; +/- signs carry the meaning, colour only reinforces it (C20). */
export function LineDiff({ lines }: { lines: readonly DiffLine[] }) {
  return (
    <pre style={s.diff}>
      {lines.map((l, i) => (
        <span key={i} style={LINE_STYLE[l.kind]}>
          {SIGN[l.kind] + l.text}
        </span>
      ))}
    </pre>
  );
}

type Props = {
  from: EvalRunConfig;
  to: EvalRunConfig;
  /** Shown when nothing differs; omit to render nothing in that case. */
  emptyLabel?: string;
  /** Extra list items (e.g. skill changes) rendered after the field changes. */
  extra?: readonly string[];
  /** Legend of the line diff, e.g. "v6 (old)" / "v7 (new)" (screen 04); omitted → no legend. */
  fromLabel?: string;
  toLabel?: string;
};

/** Model / provider / strategy changes plus the system prompt (or skill body) line diff between two configs. */
export function ConfigChanges({ from, to, emptyLabel, extra = [], fromLabel, toLabel }: Props) {
  const t = useTranslations("evalRuns");
  const fields = configChanges(from, to);
  const diff = lineDiff(configParts(from).text, configParts(to).text);
  const textChanged = hasChanges(diff);
  const headingKey = configParts(to).textKind === "skill" ? "config.skillBodyHeading" : "config.promptHeading";

  if (fields.length === 0 && !textChanged && extra.length === 0) {
    return emptyLabel ? <p style={s.muted}>{emptyLabel}</p> : null;
  }
  return (
    <div>
      {(fields.length > 0 || extra.length > 0) && (
        <ul style={s.list}>
          {fields.map((c) => (
            <li key={c.field}>{t(`config.${c.field}`, { from: c.from, to: c.to })}</li>
          ))}
          {extra.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {textChanged && (
        <div>
          <h4 style={{ ...s.heading, marginTop: 12 }}>{t(headingKey)}</h4>
          {fromLabel && toLabel && (
            <div style={s.legend}>
              <span style={s.legendItem}>
                <span style={{ ...s.legendSwatch, background: "var(--code-del)" }} aria-hidden />
                {fromLabel}
              </span>
              <span style={s.legendItem}>
                <span style={{ ...s.legendSwatch, background: "var(--code-add)" }} aria-hidden />
                {toLabel}
              </span>
            </div>
          )}
          <LineDiff lines={diff} />
        </div>
      )}
    </div>
  );
}
