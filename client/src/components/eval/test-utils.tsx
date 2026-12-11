/* Shared fixtures for the eval component tests (runs, dashboards, intl wrapper). */
import React from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalRun } from "@devdigest/shared";
import evalMessages from "../../../messages/en/eval.json";
import evalRunsMessages from "../../../messages/en/evalRuns.json";

export const messages = { eval: evalMessages, evalRuns: evalRunsMessages };

export function renderIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
}

export function makeRun(over: Partial<EvalRun> = {}): EvalRun {
  return {
    id: "run-1",
    owner_kind: "agent",
    owner_id: "agent-1",
    owner_name: "Security",
    scope: "full",
    case_id: null,
    case_name: null,
    status: "completed",
    error: null,
    started_at: "2026-05-29T09:14:00.000Z",
    finished_at: "2026-05-29T09:15:12.000Z",
    duration_ms: 72_000,
    progress: { done: 20, total: 20 },
    dataset: { version: "ds-aaaaaa", case_count: 20 },
    config: {
      kind: "agent",
      agent_version: 7,
      fingerprint: "fp-7",
      provider: "openai",
      model: "gpt-4.1",
      strategy: "single",
      system_prompt: "Be strict.",
      skills: [],
    },
    config_version: 7,
    config_note: null,
    metrics: {
      recall: 0.82,
      precision: 0.9,
      grounding_pass_rate: 0.95,
      invalid_citations: 2,
      cases_passed: 17,
      cases_total: 20,
      cases_errored: 1,
      tp: 10,
      fp_must_not_flag: 0,
      fp_unlabelled: 1,
      duplicates: 0,
    },
    cost_usd: 0.23,
    cost_partial: true,
    trials: 1,
    ...over,
  };
}
