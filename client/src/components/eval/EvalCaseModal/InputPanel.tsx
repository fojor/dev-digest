"use client";

import React, { useState } from "react";
import { Tabs } from "@devdigest/ui";
import type { EvalCaseInput } from "@devdigest/shared";
import type { EvalCaseModalLabels } from "../case-labels";
import { INPUT_TABS, type InputTab } from "./constants";
import { diffLineKind } from "./helpers";
import { DIFF_LINE_STYLE, s } from "./styles";

type Props = { input: EvalCaseInput; labels: EvalCaseModalLabels };

/** Read-only frozen input of a case: Diff, Files and PR meta tabs (AC-10, AC-13). */
export function InputPanel({ input, labels }: Props) {
  const [tab, setTab] = useState<InputTab>("diff");
  const { meta } = input;
  const rows: [string, string][] = [
    [labels.meta.repo, meta.repo],
    [labels.meta.pr, `#${meta.pr_number}`],
    [labels.meta.title, meta.title],
    [labels.meta.base, meta.base],
    [labels.meta.head, meta.head_sha],
  ];
  return (
    <div aria-label={labels.inputReadOnly}>
      <Tabs
        pad="0"
        value={tab}
        onChange={(k) => setTab(k as InputTab)}
        tabs={INPUT_TABS.map((key) => ({ key, label: labels.tabs[key] }))}
      />
      <div style={{ paddingTop: 12 }}>
        {tab === "diff" && (
          <pre className="mono" style={s.pre} data-testid="input-diff">
            {input.diff
              ? input.diff.split("\n").map((line, i) => (
                  <span key={i} data-kind={diffLineKind(line)} style={DIFF_LINE_STYLE[diffLineKind(line)]}>
                    {line || " "}
                  </span>
                ))
              : labels.noDiff}
          </pre>
        )}
        {tab === "files" &&
          (input.files.length === 0 ? (
            <div style={s.muted}>{labels.noFiles}</div>
          ) : (
            <ul className="mono" style={s.list}>
              {input.files.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          ))}
        {tab === "meta" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {rows.map(([k, v]) => (
              <div key={k} style={s.metaRow}>
                <span style={s.metaKey}>{k}</span>
                <span>{v}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
