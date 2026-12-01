"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button } from "@devdigest/ui";
import { reasonKey } from "../../helpers";
import { s } from "./styles";

interface DegradedNoticeProps {
  reason: string | null;
  /** Hidden for `flag_off`: a resync can't help there. */
  canResync: boolean;
  resyncing: boolean;
  onResync: () => void;
}

/** Incomplete-index badge with the reason, plus the Resync button. */
export function DegradedNotice({ reason, canResync, resyncing, onResync }: DegradedNoticeProps) {
  const t = useTranslations("blast");
  return (
    <div style={s.row}>
      <Badge icon="AlertTriangle" color="var(--warn)" bg="var(--warn-bg)">
        {t("degraded.badge", { reason: t(`degraded.reason.${reasonKey(reason)}`) })}
      </Badge>
      {reason === "flag_off" && <span style={s.hint}>{t("degraded.flagOffHint")}</span>}
      {canResync && (
        <Button kind="ghost" size="sm" icon="RefreshCw" disabled={resyncing} onClick={onResync}>
          {resyncing ? t("resyncing") : t("resync")}
        </Button>
      )}
    </div>
  );
}
