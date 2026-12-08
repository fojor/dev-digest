"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { OnboardingView } from "@devdigest/shared";
import { Button } from "@devdigest/ui";
import { failureKey, pageState } from "../OnboardingTourView/helpers";
import { s } from "./styles";

/** Messages above the tour: readiness notice, «changed since» banner, last-generation error. */
export function TourNotices({
  view,
  disabled,
  onGenerate,
}: {
  view: OnboardingView;
  disabled: boolean;
  onGenerate: () => void;
}) {
  const t = useTranslations("onboarding");
  const { notice, showTour } = pageState(view);
  const failed = view.generation.status === "failed";

  return (
    <div style={s.stack}>
      {notice === "not_ready" && (
        <div role="status" style={s.notice}>
          <p style={s.text}>{t("notReady")}</p>
        </div>
      )}
      {notice === "nothing_to_tour" && (
        <div role="status" style={s.notice}>
          <p style={s.text}>{t("nothingToTour")}</p>
        </div>
      )}
      {notice === "no_api_key" && (
        <div role="status" style={s.notice}>
          <p style={s.text}>
            {t("noApiKey", { provider: t(`providers.${view.provider}`) })}
            <Link href="/settings/api-keys" style={s.link}>
              {t("noApiKeyLink")}
            </Link>
          </p>
        </div>
      )}
      {showTour && view.stale && (
        <div role="status" style={s.notice}>
          <p style={s.text}>{t("changed")}</p>
          <Button size="sm" icon="RefreshCw" onClick={onGenerate} disabled={disabled}>
            {t("regenerate")}
          </Button>
        </div>
      )}
      {failed && (
        <div role="alert" style={s.notice}>
          <p style={s.text}>{t("generationError", { reason: t(`errors.${failureKey(view.generation.failure)}`) })}</p>
          <Button size="sm" onClick={onGenerate} disabled={disabled}>
            {t("tryAgain")}
          </Button>
        </div>
      )}
    </div>
  );
}
