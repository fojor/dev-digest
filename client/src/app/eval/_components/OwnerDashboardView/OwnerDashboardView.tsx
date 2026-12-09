/* /eval/agents/:id and /eval/skills/:id — one owner's eval overview under a back link and a switcher (AC-44, AC-75). */
"use client";

import React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Icon, SelectInput } from "@devdigest/ui";
import type { EvalOwnerKind } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { OwnerEvalOverview } from "@/components/eval/OwnerEvalOverview";
import { useAgents } from "@/lib/hooks/agents";
import { useSkills } from "@/lib/hooks/skills";
import { useOwnerEvalDashboard } from "@/lib/hooks/eval";
import { s } from "./styles";

/** Matches OwnerEvalOverview's initial window so both share one cached query. */
const EVAL_DEFAULT_DAYS = 30;

export function OwnerDashboardView({ ownerKind }: { ownerKind: EvalOwnerKind }) {
  const t = useTranslations("evalDashboard");
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: agents } = useAgents();
  const { data: skills } = useSkills();
  // Same query key as OwnerEvalOverview's default 30-day window, so this is a cache hit.
  const { data: dashboard } = useOwnerEvalDashboard(ownerKind, id, EVAL_DEFAULT_DAYS);

  const isSkill = ownerKind === "skill";
  const owners = (isSkill ? skills : agents) ?? [];
  const current = owners.find((o) => o.id === id);
  const model = !isSkill && current && "model" in current ? current.model : null;
  const kindLabel = t(isSkill ? "owner.kindSkill" : "owner.kindAgent");

  const crumb = [
    { label: t("crumb.lab") },
    { label: t("crumb.dashboard"), href: "/eval" },
    { label: current?.name ?? kindLabel },
  ];

  const header = (
    <div style={s.header}>
      <div style={s.headerText}>
        <Link href="/eval" style={s.back}>
          <Icon.ChevronLeft size={14} aria-hidden />
          {t(isSkill ? "owner.backSkills" : "owner.back")}
        </Link>
        <div style={s.titleRow}>
          <h1 style={s.title}>{current?.name ?? kindLabel}</h1>
          {model && (
            <span className="mono" style={s.model}>
              {model}
            </span>
          )}
        </div>
        {dashboard && (
          <p style={s.subtitle}>
            {t("owner.subtitle", { runs: dashboard.runs.length, cases: dashboard.confirmed_cases })}
          </p>
        )}
      </div>
      {owners.length > 1 && (
        <div role="group" aria-label={t("owner.switcher", { kind: kindLabel })} style={s.switcher}>
          <SelectInput
            value={id}
            mono={false}
            onChange={(next) => router.push(`/eval/${isSkill ? "skills" : "agents"}/${next}`)}
            options={owners.map((o) => ({ value: o.id, label: o.name }))}
          />
        </div>
      )}
    </div>
  );

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        <OwnerEvalOverview ownerKind={ownerKind} ownerId={id} header={header} />
      </div>
    </AppShell>
  );
}
