"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { s } from "../../styles";

/** Run button, estimated total and start errors (AC2, AC11, AC36, AC37). */
export function RunBar({
  count,
  enabled,
  pending,
  totalTime,
  totalCost,
  errorMessage,
  activeRunHref,
  onRun,
}: {
  count: number;
  enabled: boolean;
  pending: boolean;
  totalTime: string;
  totalCost: string;
  /** Message of a failed start that is not the "already running" refusal. */
  errorMessage: string | null;
  /** Results page of the multi-agent run already in progress on this PR (409). */
  activeRunHref: string | null;
  onRun: () => void;
}) {
  const t = useTranslations("multiAgent.configure");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={s.runBar}>
        <Button kind="primary" icon="Users" disabled={!enabled} loading={pending} onClick={onRun}>
          {t("run", { count })}
        </Button>
        <span className="mono" style={s.total}>
          {t("total", { time: totalTime, cost: totalCost })}
        </span>
      </div>
      {activeRunHref && (
        <div role="alert" style={s.error}>
          <span>{t("activeRun")}</span>
          <Link href={activeRunHref} style={s.link}>
            {t("openActiveRun")}
          </Link>
        </div>
      )}
      {errorMessage && (
        <div role="alert" style={s.error}>
          {errorMessage}
        </div>
      )}
    </div>
  );
}
