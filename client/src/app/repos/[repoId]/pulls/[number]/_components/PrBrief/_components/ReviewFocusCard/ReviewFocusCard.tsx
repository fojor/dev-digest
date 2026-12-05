"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import type { ReviewFocusItem } from "@devdigest/shared";
import { isChangedFile } from "../../helpers";
import { s } from "./styles";

/** Review focus: where to start reading, as file:line rows in the model's order. */
export function ReviewFocusCard({
  items,
  changedPaths,
  onOpenFile,
}: {
  items: readonly ReviewFocusItem[];
  changedPaths: readonly string[];
  onOpenFile: (path: string, line: number | null) => void;
}) {
  const t = useTranslations("brief");
  return (
    <section style={s.card}>
      <SectionLabel icon="Eye">{t("block.focus")}</SectionLabel>
      {items.length === 0 ? (
        <div style={s.muted}>{t("noFocus")}</div>
      ) : (
        <ol style={s.list}>
          {items.map((item) => {
            const where = `${item.file}:${item.line}`;
            return (
              <li key={where}>
                {isChangedFile(item.file, changedPaths) ? (
                  <button type="button" style={s.row} onClick={() => onOpenFile(item.file, item.line)}>
                    <span className="mono" style={s.location}>
                      {where}
                    </span>
                    {" — "}
                    {item.reason}
                  </button>
                ) : (
                  <span style={s.plainRow}>
                    <span className="mono">{where}</span>
                    {" — "}
                    {item.reason}
                    <span role="status" style={s.notInDiff}>
                      {t("notInDiff")}
                    </span>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
