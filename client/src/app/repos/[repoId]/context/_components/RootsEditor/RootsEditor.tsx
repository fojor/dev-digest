/* RootsEditor — the repo's context roots as an editable glob list. A rejected
   save keeps the form as typed and shows the reason next to the bad pattern. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, IconBtn, Modal } from "@devdigest/ui";
import { useSaveContextRoots } from "@/lib/hooks/project-context";
import { rootsError } from "../../helpers";
import { s } from "./styles";

export function RootsEditor({ repoId, roots, onClose }: { repoId: string; roots: string[]; onClose: () => void }) {
  const t = useTranslations("context");
  const save = useSaveContextRoots(repoId);
  const [patterns, setPatterns] = React.useState<string[]>(roots.length > 0 ? roots : [""]);
  const [error, setError] = React.useState<unknown>(null);
  const parsed = error ? rootsError(error) : null;

  const edit = (i: number, value: string) => setPatterns((p) => p.map((x, j) => (j === i ? value : x)));
  const submit = () => {
    setError(null);
    save.mutate(patterns, { onSuccess: onClose, onError: (e) => setError(e) });
  };

  return (
    <Modal
      width={640}
      title={t("roots.title")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" onClick={onClose}>
            {t("roots.cancel")}
          </Button>
          <Button kind="primary" icon="Check" onClick={submit} disabled={save.isPending}>
            {save.isPending ? t("roots.saving") : t("roots.save")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        <p style={s.hint}>{t("roots.hint")}</p>
        {patterns.map((p, i) => {
          const bad = parsed?.index === i;
          return (
            // Rows are positional (no ids): the index is their identity.
            <div key={i} style={s.row}>
              <div style={s.rowLine}>
                <input
                  className="mono"
                  value={p}
                  onChange={(e) => edit(i, e.target.value)}
                  aria-label={t("roots.patternLabel", { index: i + 1 })}
                  aria-invalid={bad || undefined}
                  style={s.input(bad)}
                />
                <IconBtn
                  icon="Trash"
                  label={t("roots.remove", { index: i + 1 })}
                  onClick={() => setPatterns((list) => list.filter((_, j) => j !== i))}
                />
              </div>
              {bad && parsed && (
                <span role="alert" style={s.error}>
                  {parsed.pattern ? `${parsed.pattern} — ` : ""}
                  {t(`roots.reasons.${parsed.reason}`)}
                </span>
              )}
            </div>
          );
        })}
        {parsed && parsed.index === null && (
          <span role="alert" style={s.error}>
            {t(`roots.reasons.${parsed.reason}`)}
          </span>
        )}
        {error != null && !parsed && (
          <span role="alert" style={s.error}>
            {t("roots.unknownError")}
          </span>
        )}
        <div>
          <Button kind="secondary" size="sm" icon="Plus" onClick={() => setPatterns((p) => [...p, ""])}>
            {t("roots.add")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
