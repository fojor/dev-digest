"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { s } from "./styles";

export type BlastView = "tree" | "graph";

const VIEWS: BlastView[] = ["tree", "graph"];

/** Tree / Graph segmented control. */
export function ViewToggle({ view, onChange }: { view: BlastView; onChange: (v: BlastView) => void }) {
  const t = useTranslations("blast");
  return (
    <div role="group" aria-label={t("viewAria")} style={s.wrap}>
      {VIEWS.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          onClick={() => onChange(v)}
          style={view === v ? s.active : s.button}
        >
          {t(`view.${v}`)}
        </button>
      ))}
    </div>
  );
}
