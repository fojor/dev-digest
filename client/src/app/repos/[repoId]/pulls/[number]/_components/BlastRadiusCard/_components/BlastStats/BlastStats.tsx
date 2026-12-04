import React from "react";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "@devdigest/ui";
import type { BlastStats as Stats } from "@devdigest/shared";
import { s } from "./styles";

const ITEMS: { key: keyof Stats; icon: IconName }[] = [
  { key: "symbols", icon: "Code" },
  { key: "callers", icon: "CornerDownRight" },
  { key: "endpoints", icon: "Globe" },
  { key: "crons", icon: "Clock" },
];

/** The stats row: counts of changed symbols, callers, endpoints and crons. */
export function BlastStats({ stats }: { stats: Stats }) {
  const t = useTranslations("blast");
  return (
    <>
      {ITEMS.map(({ key, icon }) => {
        const I = Icon[icon];
        return (
          <span key={key} style={s.item}>
            <I size={13} style={s.icon} />
            <span className="tnum" style={s.num}>
              {stats[key]}
            </span>
            {t(`stat.${key}`, { count: stats[key] })}
          </span>
        );
      })}
    </>
  );
}
