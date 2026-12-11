"use client";

import React, { useState } from "react";
import { Button, Icon, IconBtn, Modal } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { activeRunIdOf, useDeleteEvalCase, useStartCaseRun } from "@/lib/hooks/eval";
import type { CaseListLabels } from "../case-labels";
import { ROW_STATE_VISUAL, caseRowState, firstMustFindChip } from "./helpers";
import { s } from "./styles";

type Props = {
  cases: readonly EvalCase[];
  labels: CaseListLabels;
  /** Opens the case in `EvalCaseModal`. */
  onOpen: (evalCase: EvalCase) => void;
};

/** Rows of an owner's eval cases with Run case, Open and Delete (with confirmation) actions (AC-9, AC-14, AC-50). */
export function CaseList({ cases, labels, onOpen }: Props) {
  const [pendingDelete, setPendingDelete] = useState<EvalCase | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const startRun = useStartCaseRun();
  const remove = useDeleteEvalCase();

  if (cases.length === 0) return <div style={s.empty}>{labels.empty}</div>;

  async function run(id: string) {
    setNotice(null);
    try {
      await startRun.mutateAsync(id);
    } catch (err) {
      if (activeRunIdOf(err)) setNotice(labels.runActive);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    setPendingDelete(null);
    await remove.mutateAsync(id).catch(() => undefined);
  }

  return (
    <>
      {notice && (
        <div role="status" style={s.notice}>
          {notice}
        </div>
      )}
      <ul style={s.list}>
        {cases.map((c) => {
          const state = caseRowState(c);
          const visual = ROW_STATE_VISUAL[state];
          const StateIcon = Icon[visual.icon];
          const chip = firstMustFindChip(c.expectations) ?? labels.noMustFind;
          return (
            <li key={c.id} style={s.row}>
              <StateIcon size={18} style={{ color: visual.color, flexShrink: 0 }} aria-hidden />
              <div style={s.main}>
                <span className="mono" style={s.name}>
                  {c.name}
                </span>
                <span style={s.sub}>
                  {c.last_result && (state === "passed" || state === "failed") ? (
                    <>
                      {/* The check / cross icon shows passed vs failed; the word stays for screen readers (screen 05). */}
                      <span style={s.srOnly}>{labels.status[state]} · </span>
                      {labels.expectedGot(c.last_result.expected_count, c.last_result.got_count)}
                    </>
                  ) : (
                    <>
                      {labels.status[state]}
                      {c.last_result && ` · ${labels.expectedGot(c.last_result.expected_count, c.last_result.got_count)}`}
                    </>
                  )}
                </span>
              </div>
              <span style={s.chip}>{chip}</span>
              <div style={s.actions}>
                <IconBtn icon="Play" label={`${labels.run}: ${c.name}`} onClick={() => run(c.id)} />
                <IconBtn icon="Edit" label={`${labels.open}: ${c.name}`} onClick={() => onOpen(c)} />
                <IconBtn icon="Trash" label={`${labels.delete}: ${c.name}`} onClick={() => setPendingDelete(c)} />
              </div>
            </li>
          );
        })}
      </ul>
      {pendingDelete && (
        <Modal
          width={440}
          title={labels.deleteTitle}
          onClose={() => setPendingDelete(null)}
          footer={
            <div style={s.dialogFooter}>
              <Button kind="secondary" onClick={() => setPendingDelete(null)}>
                {labels.cancel}
              </Button>
              <Button kind="danger" onClick={confirmDelete}>
                {labels.deleteConfirm}
              </Button>
            </div>
          }
        >
          <div style={s.dialogBody}>{labels.deleteBody(pendingDelete.name)}</div>
        </Modal>
      )}
    </>
  );
}
