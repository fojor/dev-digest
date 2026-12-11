/* Label bundles of the eval case components. The components take already-translated strings;
   the caller (which owns the `evalCases` namespace) builds them with these functions, passing
   `useTranslations("evalCases")`. Pure — no React. */
import type { EvalRunStatus } from "@devdigest/shared";
import type { CaseRowState, ExpectationsIssue } from "./EvalCaseModal/helpers";

export type Translator = (key: string, values?: Record<string, string | number>) => string;

const ROW_STATES: readonly CaseRowState[] = ["passed", "failed", "errored", "never_run", "draft"];
const RUN_STATUSES: readonly EvalRunStatus[] = ["queued", "running", "completed", "failed"];

export type EvalCaseModalLabels = {
  title: (name: string) => string;
  untitled: string;
  subtitle: string;
  close: string;
  name: string;
  input: string;
  inputReadOnly: string;
  tabs: { diff: string; files: string; meta: string };
  noDiff: string;
  noFiles: string;
  meta: { repo: string; pr: string; title: string; base: string; head: string };
  expected: string;
  validJson: string;
  invalidJson: string;
  skeleton: string;
  issue: (issue: ExpectationsIssue) => string;
  owner: string;
  ownerKind: { agent: string; skill: string };
  runOnSave: string;
  cancel: string;
  runCase: string;
  save: string;
  saving: string;
  confirm: string;
  saveFirst: string;
  blocked: string;
  runActive: string;
  status: Record<CaseRowState, string>;
  lastRun: (status: string) => string;
  neverRun: string;
  expectedGot: (expected: number, got: number) => string;
  duration: (seconds: string) => string;
  runStatus: Record<EvalRunStatus, string>;
  runProgress: (status: string, done: number, total: number) => string;
};

export type CaseListLabels = {
  empty: string;
  noMustFind: string;
  run: string;
  open: string;
  delete: string;
  deleteTitle: string;
  deleteBody: (name: string) => string;
  deleteConfirm: string;
  cancel: string;
  runActive: string;
  status: Record<CaseRowState, string>;
  expectedGot: (expected: number, got: number) => string;
};

const record = <K extends string>(keys: readonly K[], f: (k: K) => string): Record<K, string> =>
  Object.fromEntries(keys.map((k) => [k, f(k)])) as Record<K, string>;

function issueMessage(t: Translator, issue: ExpectationsIssue): string {
  switch (issue.code) {
    case "invalid_json":
      return t("modal.errors.invalid_json");
    case "not_valid":
      return t("modal.errors.not_valid", { detail: issue.detail });
    case "bad_range":
      return t("modal.errors.bad_range", { n: issue.index + 1 });
    case "file_not_in_diff":
      return t("modal.errors.file_not_in_diff", { n: issue.index + 1, file: issue.file });
    case "no_hunk":
      return t("modal.errors.no_hunk", { n: issue.index + 1, file: issue.file });
    case "contradictory":
      return t("modal.errors.contradictory", { n: issue.index + 1 });
  }
}

export function buildEvalCaseModalLabels(t: Translator): EvalCaseModalLabels {
  return {
    title: (name) => t("modal.title", { name }),
    untitled: t("modal.untitled"),
    subtitle: t("modal.subtitle"),
    close: t("modal.close"),
    name: t("modal.name"),
    input: t("modal.input"),
    inputReadOnly: t("modal.inputReadOnly"),
    tabs: { diff: t("modal.tabs.diff"), files: t("modal.tabs.files"), meta: t("modal.tabs.meta") },
    noDiff: t("modal.noDiff"),
    noFiles: t("modal.noFiles"),
    meta: {
      repo: t("modal.meta.repo"),
      pr: t("modal.meta.pr"),
      title: t("modal.meta.title"),
      base: t("modal.meta.base"),
      head: t("modal.meta.head"),
    },
    expected: t("modal.expected"),
    validJson: t("modal.validJson"),
    invalidJson: t("modal.invalidJson"),
    skeleton: t("modal.skeleton"),
    issue: (issue) => issueMessage(t, issue),
    owner: t("modal.owner"),
    ownerKind: { agent: t("modal.ownerAgent"), skill: t("modal.ownerSkill") },
    runOnSave: t("modal.runOnSave"),
    cancel: t("modal.cancel"),
    runCase: t("modal.runCase"),
    save: t("modal.save"),
    saving: t("modal.saving"),
    confirm: t("modal.confirm"),
    saveFirst: t("modal.saveFirst"),
    blocked: t("modal.blocked"),
    runActive: t("modal.runActive"),
    status: record(ROW_STATES, (k) => t(`status.${k}`)),
    lastRun: (status) => t("modal.lastRun", { status }),
    neverRun: t("modal.neverRun"),
    expectedGot: (expected, got) => t("expectedGot", { expected, got }),
    duration: (seconds) => t("modal.duration", { seconds }),
    runStatus: record(RUN_STATUSES, (k) => t(`runStatus.${k}`)),
    runProgress: (status, done, total) => t("modal.runProgress", { status, done, total }),
  };
}

export function buildCaseListLabels(t: Translator): CaseListLabels {
  return {
    empty: t("list.empty"),
    noMustFind: t("list.noMustFind"),
    run: t("list.run"),
    open: t("list.open"),
    delete: t("list.delete"),
    deleteTitle: t("list.deleteTitle"),
    deleteBody: (name) => t("list.deleteBody", { name }),
    deleteConfirm: t("list.deleteConfirm"),
    cancel: t("list.cancel"),
    runActive: t("list.runActive"),
    status: record(ROW_STATES, (k) => t(`status.${k}`)),
    expectedGot: (expected, got) => t("expectedGot", { expected, got }),
  };
}
