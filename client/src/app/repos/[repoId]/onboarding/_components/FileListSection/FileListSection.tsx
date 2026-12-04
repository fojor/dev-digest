"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { OnboardingFileItem } from "@devdigest/shared";
import { Button, Icon } from "@devdigest/ui";
import { openUrl, splitReason } from "./helpers";
import { s } from "./styles";

export function FileListSection({
  items,
  repoFullName,
  sha,
  numbered = false,
}: {
  items: OnboardingFileItem[];
  repoFullName: string;
  sha: string;
  numbered?: boolean;
}) {
  const t = useTranslations("onboarding");
  if (items.length === 0) return <p style={s.empty}>{t("empty.other")}</p>;

  return (
    <ul style={s.list}>
      {items.map((item, i) => (
        <li key={item.path} style={s.row}>
          {numbered && <span style={s.number}>{i + 1}</span>}
          {item.kind === "dir" ? (
            <Icon.Folder size={16} style={s.icon} aria-hidden="true" />
          ) : (
            <Icon.File size={16} style={s.icon} aria-hidden="true" />
          )}
          <div style={s.text}>
            <span className="mono" style={s.path}>
              {item.path}
            </span>
            <span aria-hidden="true" style={s.reason}>
              {" — "}
            </span>
            <span style={s.reason}>
              {splitReason(item.reason, items).map((seg, k) =>
                seg.code ? (
                  <code key={k} className="mono" style={s.code}>
                    {seg.text}
                  </code>
                ) : (
                  <React.Fragment key={k}>{seg.text}</React.Fragment>
                ),
              )}
            </span>
          </div>
          <Button
            size="sm"
            aria-label={`${t("open")} ${item.path}`}
            onClick={() => window.open(openUrl(item, repoFullName, sha), "_blank", "noopener,noreferrer")}
          >
            {t("open")}
          </Button>
        </li>
      ))}
    </ul>
  );
}
