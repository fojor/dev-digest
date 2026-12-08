"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SectionLabel } from "@devdigest/ui";
import type { Risk } from "@devdigest/shared";
import { SEVERITY_STYLE } from "../../constants";
import { isChangedFile } from "../../helpers";
import { s, severityLabel } from "./styles";

/** Risk areas of the brief: severity, title, an expandable explanation and the files the risk touches. */
export function RiskAreasCard({
  risks,
  changedPaths,
  onOpenFile,
}: {
  risks: readonly Risk[];
  changedPaths: readonly string[];
  onOpenFile: (path: string, line: number | null) => void;
}) {
  const t = useTranslations("brief");
  const [open, setOpen] = React.useState<ReadonlySet<number>>(() => new Set());
  const toggle = (i: number) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(i)) next.add(i);
      return next;
    });

  return (
    <section style={s.card}>
      <SectionLabel icon="AlertTriangle">{t("block.risks")}</SectionLabel>
      {risks.length === 0 ? (
        <div style={s.muted}>{t("noRisks")}</div>
      ) : (
        <ul style={s.list}>
          {risks.map((risk, i) => {
            const style = SEVERITY_STYLE[risk.severity];
            const SevIcon = Icon[style.icon];
            const expanded = open.has(i);
            return (
              <li key={`${i}-${risk.title}`} style={s.item}>
                <div style={s.head}>
                  <SevIcon size={14} style={{ color: style.color, flexShrink: 0, marginTop: 2 }} aria-hidden />
                  <span style={s.title}>{risk.title}</span>
                  <span style={severityLabel(style.color)}>{t(`severity.${risk.severity}`)}</span>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => toggle(i)}
                    style={s.toggle}
                  >
                    {t(expanded ? "risk.collapse" : "risk.expand")}
                  </button>
                </div>
                {expanded && <p style={s.explanation}>{risk.explanation}</p>}
                <div style={s.files}>
                  {risk.file_refs.map((path) => (
                    <div key={path} style={s.fileRow}>
                      {isChangedFile(path, changedPaths) ? (
                        <button type="button" className="mono" style={s.pathButton} onClick={() => onOpenFile(path, null)}>
                          {path}
                        </button>
                      ) : (
                        <>
                          <span className="mono" style={s.pathText}>
                            {path}
                          </span>
                          <span role="status" style={s.notInDiff}>
                            {t("notInDiff")}
                          </span>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
