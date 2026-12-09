"use client";

import React, { useState } from "react";
import { Button, FormField, Icon, Modal, TextInput, Toggle } from "@devdigest/ui";
import type { EvalCase, EvalCaseDraft } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import {
  activeRunIdOf,
  useConfirmEvalCase,
  useCreateEvalCase,
  useStartCaseRun,
  useUpdateEvalCase,
} from "@/lib/hooks/eval";
import type { EvalCaseModalLabels } from "../case-labels";
import { useDialogKeys } from "../hooks/useDialogKeys";
import { InputPanel } from "./InputPanel";
import { LastRunArea } from "./LastRunArea";
import { RunProgress } from "./RunProgress";
import { useEvalCaseForm } from "./hooks/useEvalCaseForm";
import { useRunOnSave } from "./hooks/useRunOnSave";
import { s } from "./styles";

type Source =
  | { mode: "create-from-draft"; draft: EvalCaseDraft; evalCase?: undefined }
  | { mode: "edit"; evalCase: EvalCase; draft?: undefined };

type Props = Source & {
  labels: EvalCaseModalLabels;
  /** Owner (agent / skill) name shown before the subtitle; derived from the draft when omitted. */
  ownerName?: string;
  onClose: () => void;
  /** Called after a successful create / update / confirm. */
  onSaved?: (saved: EvalCase) => void;
};

const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/**
 * Eval case editor (create from a finding draft, or edit a saved case). The input is frozen and
 * read-only; name and expectations are editable and validated live against the frozen diff.
 */
export function EvalCaseModal(props: Props) {
  const { labels, onClose, onSaved } = props;
  const [saved, setSaved] = useState<EvalCase | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [runOnSave, setRunOnSave] = useRunOnSave();

  const effective = saved ?? props.evalCase ?? null;
  const form = useEvalCaseForm(effective ? { kind: "case", evalCase: effective } : { kind: "draft", draft: props.draft! });
  const create = useCreateEvalCase();
  const update = useUpdateEvalCase();
  const confirm = useConfirmEvalCase();
  const startRun = useStartCaseRun();

  const bodyRef = useDialogKeys<HTMLDivElement>(onClose);

  const draft = props.draft;
  const ownerName =
    props.ownerName ??
    draft?.owner_options.find((o) => o.kind === draft.owner_kind && o.id === draft.owner_id)?.name;
  const input = (effective ?? draft)!.input;
  const status = effective?.status ?? draft?.status;
  const saving = create.isPending || update.isPending;
  const owners = draft?.owner_options ?? [];
  const showOwnerChoice = !effective && owners.some((o) => o.kind === "skill");

  async function launchRun(caseId: string) {
    try {
      const run = await startRun.mutateAsync(caseId);
      setRunId(run.id);
    } catch (err) {
      const active = activeRunIdOf(err);
      if (active) {
        setRunId(active);
        setNotice(labels.runActive);
      } else {
        setServerError(errorMessage(err));
      }
    }
  }

  async function save() {
    if (!form.validation.ok) return;
    const expectations = form.validation.expectations;
    setServerError(null);
    setNotice(null);
    let result: EvalCase;
    try {
      result = effective
        ? await update.mutateAsync({ id: effective.id, patch: { name: form.name.trim(), expectations } })
        : await create.mutateAsync({
            name: form.name.trim(),
            status: draft!.status,
            input: draft!.input,
            expectations,
            notes: draft!.notes,
            source_finding_id: draft!.source_finding_id,
            owner_kind: form.ownerKind,
            owner_id: form.ownerId,
          });
    } catch (err) {
      // A rejected save (e.g. 422) keeps the form and starts no run (AC-57).
      setServerError(err instanceof ApiError ? err.message : errorMessage(err));
      return;
    }
    setSaved(result);
    onSaved?.(result);
    if (runOnSave) await launchRun(result.id);
  }

  async function confirmCase() {
    if (!effective) return;
    setServerError(null);
    try {
      const result = await confirm.mutateAsync(effective.id);
      setSaved(result);
      onSaved?.(result);
    } catch (err) {
      setServerError(errorMessage(err));
    }
  }

  const issueText = form.validation.ok ? null : labels.issue(form.validation.issue);
  const errorText = serverError ?? issueText;
  const runDisabled = !effective || form.dirty;

  const footer = (
    <div style={s.footer}>
      <label style={s.footerToggle}>
        <Toggle on={runOnSave} onChange={setRunOnSave} />
        {labels.runOnSave}
      </label>
      <Button kind="secondary" onClick={onClose}>
        {labels.cancel}
      </Button>
      {effective && status === "draft" && (
        <Button kind="secondary" disabled={form.dirty || !form.canSave || confirm.isPending} onClick={confirmCase}>
          {labels.confirm}
        </Button>
      )}
      {effective && (
        <span title={form.dirty ? labels.saveFirst : undefined}>
          <Button
            kind="secondary"
            icon="Play"
            disabled={runDisabled || startRun.isPending}
            onClick={() => launchRun(effective.id)}
          >
            {labels.runCase}
          </Button>
        </span>
      )}
      <Button kind="primary" icon="Check" disabled={!form.canSave || saving} onClick={save}>
        {saving ? labels.saving : labels.save}
      </Button>
    </div>
  );

  return (
    <Modal
      width={1000}
      title={labels.title(form.name || labels.untitled)}
      subtitle={ownerName ? `${ownerName} · ${labels.subtitle}` : labels.subtitle}
      onClose={onClose}
      footer={footer}
    >
      <div ref={bodyRef} style={s.body}>
        <div style={s.column}>
          <FormField label={labels.name} required>
            <TextInput value={form.name} onChange={form.setName} aria-label={labels.name} mono />
          </FormField>
          {showOwnerChoice && (
            <fieldset style={s.radioGroup}>
              <legend style={s.label}>{labels.owner}</legend>
              {owners.map((o) => {
                const key = `${o.kind}:${o.id}`;
                return (
                  <label key={key} style={s.radio}>
                    <input
                      type="radio"
                      name="eval-owner"
                      checked={form.owner === key}
                      onChange={() => form.setOwner(key)}
                    />
                    {o.name} ({labels.ownerKind[o.kind]})
                  </label>
                );
              })}
            </fieldset>
          )}
          <div style={s.label}>{labels.input}</div>
          <InputPanel input={input} labels={labels} />
        </div>
        <div style={s.columnRight}>
          <div style={s.expectedHead}>
            <label htmlFor="eval-expectations" style={s.expectedLabel}>
              {labels.expected}
            </label>
            <span style={form.validation.ok ? s.valid : s.invalid}>
              {form.validation.ok ? <Icon.Check size={13} aria-hidden /> : <Icon.X size={13} aria-hidden />}
              {form.validation.ok ? labels.validJson : labels.invalidJson}
            </span>
            <span style={{ marginLeft: "auto" }}>
              <Button kind="secondary" size="sm" icon="Plus" onClick={form.addSkeleton}>
                {labels.skeleton}
              </Button>
            </span>
          </div>
          <textarea
            id="eval-expectations"
            className="mono"
            style={s.textarea}
            value={form.text}
            spellCheck={false}
            aria-invalid={!form.validation.ok}
            aria-describedby={errorText ? "eval-expectations-error" : undefined}
            onChange={(e) => form.setText(e.target.value)}
          />
          {errorText && (
            <div id="eval-expectations-error" role="alert" style={s.error}>
              {errorText}
            </div>
          )}
          {form.blocked && <div style={s.notice}>{labels.blocked}</div>}
          {notice && (
            <div role="status" style={s.notice}>
              {notice}
            </div>
          )}
          {effective && !runId && <LastRunArea result={effective.last_result} labels={labels} />}
          {runId && <RunProgress runId={runId} labels={labels} />}
        </div>
      </div>
    </Modal>
  );
}
