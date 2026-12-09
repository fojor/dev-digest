"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Modal, Skeleton } from "@devdigest/ui";
import type { EvalPromotePreview, EvalRun } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useEvalPromotePreview, usePromoteRun } from "@/lib/hooks/eval";
import { configVersionLabel } from "@/lib/eval-format";
import { ConfigChanges } from "../CompareModal";
import { useDialogKeys } from "../hooks/useDialogKeys";

type Props = {
  run: EvalRun;
  onClose: () => void;
};

const listStyle = { margin: "8px 0 0", paddingLeft: 18, fontSize: 13, display: "flex", flexDirection: "column", gap: 4 } as const;
const bodyStyle = { display: "flex", flexDirection: "column", gap: 14, padding: "18px 24px", fontSize: 14 } as const;
const mutedStyle = { color: "var(--text-muted)", fontSize: 13, margin: 0 } as const;

type SkillNotesProps = Pick<EvalPromotePreview, "omitted_skills" | "skills_not_rolled_back">;

function SkillNotes({ omitted_skills, skills_not_rolled_back }: SkillNotesProps) {
  const t = useTranslations("evalRuns");
  if (omitted_skills.length === 0 && skills_not_rolled_back.length === 0) return null;
  return (
    <ul style={listStyle}>
      {omitted_skills.map((sk) => (
        <li key={`o-${sk.id}`}>{t("promote.omitted", { name: sk.name })}</li>
      ))}
      {skills_not_rolled_back.map((sk) => (
        <li key={`n-${sk.id}`}>
          {t("promote.notRolledBack", { name: sk.name, current: sk.current_version, run: sk.run_version })}
        </li>
      ))}
    </ul>
  );
}

/** Confirm dialog for "Promote vN" / "Promote sN": frozen vs current config, then the mutation (AC-69–AC-74). */
export function PromoteDialog({ run, onClose }: Props) {
  const t = useTranslations("evalRuns");
  const { data: preview, isError, refetch } = useEvalPromotePreview(run.id);
  const promote = usePromoteRun();
  const ref = useDialogKeys<HTMLDivElement>(onClose);

  const isSkill = run.owner_kind === "skill";
  const version = configVersionLabel(run);
  const done = promote.data;
  const errorMessage = promote.error
    ? promote.error instanceof ApiError
      ? promote.error.message
      : String(promote.error)
    : null;

  const footer = done ? (
    <Button kind="primary" size="sm" onClick={onClose}>
      {t("promote.close")}
    </Button>
  ) : (
    <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
      <Button kind="ghost" size="sm" onClick={onClose}>
        {t("promote.cancel")}
      </Button>
      <Button
        kind="primary"
        size="sm"
        disabled={!preview || preview.is_current}
        loading={promote.isPending}
        onClick={() => promote.mutate(run.id)}
      >
        {isSkill ? t("promote.confirmSkill") : t("promote.confirm")}
      </Button>
    </div>
  );

  return (
    <Modal width={720} title={isSkill ? t("promote.titleSkill", { version }) : t("promote.title", { version })} onClose={onClose} footer={footer}>
      <div ref={ref} style={bodyStyle}>
        {done ? (
          <div role="status">
            <p style={{ margin: 0 }}>
              {isSkill
                ? t("promote.doneSkill", { version: done.new_version })
                : t("promote.done", { version: done.new_version })}
            </p>
            <SkillNotes omitted_skills={done.omitted_skills} skills_not_rolled_back={done.skills_not_rolled_back} />
          </div>
        ) : isError ? (
          <ErrorState title={t("promote.error")} onRetry={() => void refetch()} />
        ) : !preview ? (
          <div role="status" aria-label={t("promote.loading")}>
            <Skeleton height={100} />
          </div>
        ) : (
          <>
            <p style={mutedStyle}>{isSkill ? t("promote.skillIntro", { version }) : t("promote.agentIntro")}</p>
            {preview.is_current ? (
              <p role="status" style={{ margin: 0 }}>
                {t("promote.isCurrent")}
              </p>
            ) : (
              <section>
                <h3 style={{ ...mutedStyle, fontWeight: 700, margin: "0 0 8px" }}>{t("promote.changesHeading")}</h3>
                <ConfigChanges from={preview.current} to={preview.frozen} emptyLabel={t("promote.noChanges")} />
                <SkillNotes omitted_skills={preview.omitted_skills} skills_not_rolled_back={preview.skills_not_rolled_back} />
              </section>
            )}
          </>
        )}
        {errorMessage && !done && (
          <div role="alert" style={{ color: "var(--crit)", fontSize: 13 }}>
            {t("promote.failed", { message: errorMessage })}
          </div>
        )}
      </div>
    </Modal>
  );
}
