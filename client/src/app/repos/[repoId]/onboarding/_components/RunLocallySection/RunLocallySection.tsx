"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { OnboardingCommand } from "@devdigest/shared";
import { Button } from "@devdigest/ui";
import { useCopyFeedback } from "./hooks/useCopyFeedback";
import { s } from "./styles";

export function RunLocallySection({ items }: { items: OnboardingCommand[] }) {
  const t = useTranslations("onboarding");
  const { copiedKey, copy } = useCopyFeedback();
  if (items.length === 0) return <p style={s.empty}>{t("empty.runLocally")}</p>;

  return (
    <div>
      <p style={s.hint}>{t("runHint")}</p>
      <ol style={s.list}>
        {items.map((item, i) => {
          const key = `${i}:${item.command}`;
          const copied = copiedKey === key;
          return (
            <li key={key} style={s.row}>
              <span style={s.number}>{i + 1}</span>
              <div style={s.text}>
                <code className="mono" style={s.command}>
                  {item.command}
                </code>
                <span className="mono" style={s.source}>
                  {t("sourceFile", { path: item.source })}
                </span>
              </div>
              <Button
                size="sm"
                kind="ghost"
                icon={copied ? "Check" : "Copy"}
                aria-label={t("copy", { n: i + 1 })}
                onClick={() => copy(key, item.command)}
              >
                {copied ? t("copied") : undefined}
              </Button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
