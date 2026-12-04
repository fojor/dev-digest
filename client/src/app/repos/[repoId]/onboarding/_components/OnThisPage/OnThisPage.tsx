"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { useActiveSection } from "./hooks/useActiveSection";
import { s } from "./styles";

export interface OnThisPageItem {
  id: string;
  title: string;
}

export function OnThisPage({ items }: { items: readonly OnThisPageItem[] }) {
  const t = useTranslations("onboarding");
  const active = useActiveSection(items.map((i) => i.id));

  const go = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth" });
    document.getElementById(`${id}-title`)?.focus({ preventScroll: true });
  };

  return (
    <nav aria-label={t("onThisPage")} style={s.nav}>
      <p style={s.label}>{t("onThisPage")}</p>
      <ul style={s.list}>
        {items.map((i) => (
          <li key={i.id}>
            <button
              type="button"
              style={s.item(i.id === active)}
              aria-current={i.id === active ? "true" : undefined}
              onClick={() => go(i.id)}
            >
              {i.title}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
