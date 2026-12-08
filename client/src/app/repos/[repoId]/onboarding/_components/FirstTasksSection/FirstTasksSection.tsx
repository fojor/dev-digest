"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { s } from "./styles";

const TASK_KEYS = ["run", "test", "read", "pr"] as const;

/** Fixed checklist — the same for every repository, never written by the model. */
export function FirstTasksSection() {
  const t = useTranslations("onboarding");
  return (
    <ol style={s.list}>
      {TASK_KEYS.map((k) => (
        <li key={k}>{t(`firstTasks.${k}`)}</li>
      ))}
    </ol>
  );
}
