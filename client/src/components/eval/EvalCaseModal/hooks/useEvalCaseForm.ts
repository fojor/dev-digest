"use client";

import { useMemo, useState } from "react";
import type { EvalCase, EvalCaseDraft } from "@devdigest/shared";
import {
  appendSkeleton,
  isBlockedDraft,
  normalizeText,
  stringifyExpectations,
  validateExpectationsText,
} from "../helpers";

type Source = { kind: "draft"; draft: EvalCaseDraft } | { kind: "case"; evalCase: EvalCase };

const ownerKey = (kind: string, id: string) => `${kind}:${id}`;

/** Editable state of the case modal: name, expectations text, owner choice and its derived validity. */
export function useEvalCaseForm(source: Source) {
  const base = source.kind === "draft" ? source.draft : source.evalCase;
  const initialText = useMemo(() => stringifyExpectations(base.expectations), [base.expectations]);

  const [name, setName] = useState(base.name);
  const [text, setText] = useState(initialText);
  const [owner, setOwner] = useState(ownerKey(base.owner_kind, base.owner_id));

  const diff = base.input.diff;
  const validation = useMemo(() => validateExpectationsText(text, diff), [text, diff]);
  const blocked = source.kind === "draft" && isBlockedDraft(source.draft);
  const dirty = name !== base.name || normalizeText(text) !== normalizeText(initialText);

  const [ownerKind, ownerId] = owner.split(/:(.*)/s) as [EvalCase["owner_kind"], string];
  const firstFile = base.input.files[0] ?? "";

  return {
    name,
    setName,
    text,
    setText,
    addSkeleton: () => setText((t) => appendSkeleton(t, firstFile)),
    owner,
    setOwner,
    ownerKind,
    ownerId,
    validation,
    blocked,
    dirty,
    canSave: validation.ok && !blocked && name.trim().length > 0,
  };
}

export { ownerKey };
