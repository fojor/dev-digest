import { describe, expect, it } from "vitest";
import type { CiTargetCheck } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { applyChange, buildInstallRequest, canContinue, initialState, installReasonKey, toggleTrigger } from "./helpers";
import { STEP_CONFIGURE, STEP_PREVIEW, STEP_TARGET } from "./constants";

const target = (over: Partial<CiTargetCheck> = {}): CiTargetCheck => ({
  repo: { id: "r1", full_name: "acme/api", default_branch: "main", visibility: "private" },
  model: { provider: "openai", model: "gpt-4.1", openrouter_id: "openai/gpt-4.1" },
  other_agent: null,
  secrets: { OPENROUTER_API_KEY: "set" },
  check_name: "devdigest-review",
  ...over,
});
const ctx = { target: target(), previewReady: true, workflowErrors: 0, workflowPending: false };

describe("wizard helpers", () => {
  it("AC3 / AC41 / AC42: Target needs a repo, an OpenRouter id and a confirmed replacement", () => {
    const base = { ...initialState(), step: STEP_TARGET };
    expect(canContinue(base, ctx)).toBe(false);
    const withRepo = { ...base, repoId: "r1" };
    expect(canContinue(withRepo, ctx)).toBe(true);
    const noModel = target({ model: { provider: "x", model: "m", openrouter_id: null } });
    expect(canContinue(withRepo, { ...ctx, target: noModel })).toBe(false);
    const other = target({ other_agent: { name: "Perf", source: "installation" } });
    expect(canContinue(withRepo, { ...ctx, target: other })).toBe(false);
    expect(canContinue({ ...withRepo, confirmReplace: true }, { ...ctx, target: other })).toBe(true);
  });

  it("AC7: Preview is blocked by workflow errors or a pending check", () => {
    const s = { ...initialState(), step: STEP_PREVIEW };
    expect(canContinue(s, ctx)).toBe(true);
    expect(canContinue(s, { ...ctx, workflowErrors: 1 })).toBe(false);
    expect(canContinue(s, { ...ctx, workflowPending: true })).toBe(false);
    expect(canContinue(s, { ...ctx, previewReady: false })).toBe(false);
  });

  it("AC9: Configure needs at least one trigger; defaults are opened + synchronize", () => {
    const s = { ...initialState(), step: STEP_CONFIGURE };
    expect(s.triggers).toEqual(["opened", "synchronize"]);
    expect(canContinue(s, ctx)).toBe(true);
    expect(canContinue({ ...s, triggers: [] }, ctx)).toBe(false);
    expect(toggleTrigger(["synchronize"], "opened")).toEqual(["opened", "synchronize"]);
  });

  it("applyChange updates triggers and post_as", () => {
    const c = { triggers: ["opened" as const], postAs: "github_review" as const };
    expect(applyChange(c, { kind: "post_as", value: "none" }).postAs).toBe("none");
    expect(applyChange(c, { kind: "trigger", trigger: "reopened" }).triggers).toEqual(["opened", "reopened"]);
  });

  it("the install request carries the workflow only when edited", () => {
    const s = { ...initialState(), repoId: "r1" };
    expect(buildInstallRequest(s)).toMatchObject({ repo_id: "r1", confirm_replace: false });
    expect(buildInstallRequest(s)).not.toHaveProperty("workflow");
    expect(buildInstallRequest({ ...s, workflowText: "name: x" })?.workflow).toBe("name: x");
    expect(buildInstallRequest(initialState())).toBeNull();
  });

  it("AC15: maps a ci_install_failed reason, unknown otherwise", () => {
    const err = new ApiError("failed", 502, "ci_install_failed", { reason: "workflow_permission" });
    expect(installReasonKey(err)).toBe("workflowPermission");
    expect(installReasonKey(new Error("x"))).toBe("unknown");
  });
});
