import type { ContextAttachmentState, ContextDocType } from "@devdigest/shared";

/** One row of the attached-documents list (agent or skill Context tab). */
export interface ContextDocRow {
  path: string;
  type: ContextDocType;
  /** Tokens of the exact prompt block; null when unknown / unreadable. */
  tokens: number | null;
  /** Reaches the prompt: own attachment or inherited from a skill. */
  attached: boolean;
  /** Inherited from a skill — shown checked, not editable here. */
  readOnly: boolean;
  /** Skill name for inherited rows. */
  via?: string;
  state: ContextAttachmentState;
}

/** Already-translated strings (the caller owns the i18n namespace). */
export interface ContextDocListLabels {
  filterPlaceholder: string;
  noMatch: string;
  empty: string;
  dragHandle: (path: string) => string;
  preview: string;
  previewAria: (path: string) => string;
  loading: string;
  loadError: string;
  tokens: (count: number) => string;
  via: (skill: string) => string;
  uncountable: string;
  types: Record<ContextDocType, string>;
  states: Record<Exclude<ContextAttachmentState, "ok">, string>;
}
