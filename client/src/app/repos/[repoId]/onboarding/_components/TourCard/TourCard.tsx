"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "@devdigest/ui";
import { s } from "./styles";

export function TourCard({
  id,
  title,
  icon,
  failed = false,
  children,
}: {
  id: string;
  title: string;
  icon: IconName;
  failed?: boolean;
  children?: React.ReactNode;
}) {
  const t = useTranslations("onboarding");
  const [open, setOpen] = React.useState(true);
  const Ico = Icon[icon];
  const bodyId = `${id}-body`;

  return (
    <section id={id} aria-labelledby={`${id}-title`} style={s.card}>
      <h2 id={`${id}-title`} tabIndex={-1} style={s.heading}>
        <button
          type="button"
          style={s.header}
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={t("toggleSection", { section: title })}
          onClick={() => setOpen((o) => !o)}
        >
          <span style={s.iconBox}>
            <Ico size={16} />
          </span>
          <span style={s.title}>{title}</span>
          <Icon.ChevronDown size={16} style={s.chevron(open)} />
        </button>
      </h2>
      <div id={bodyId} hidden={!open} style={s.body}>
        {failed ? <p style={s.failed}>{t("sectionFailed")}</p> : children}
      </div>
    </section>
  );
}
