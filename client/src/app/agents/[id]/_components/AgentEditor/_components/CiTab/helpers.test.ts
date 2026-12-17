import { describe, expect, it } from "vitest";
import type { CiInstallationView } from "@devdigest/shared";
import { pickUpdateTarget, stateLabel, stateTone, toWizardInitial } from "./helpers";

const inst = (over: Partial<CiInstallationView> = {}): CiInstallationView => ({
  id: "i1",
  repo: "acme/api",
  repo_id: "r1",
  target: "gha",
  state: "active",
  exported_version: 2,
  current_version: 2,
  exported_fail_on: "critical",
  replaced_by_agent_name: null,
  pr_url: null,
  last_run: null,
  last_rejection: null,
  choices: { triggers: ["opened"], post_as: "pr_comment", install_method: "zip", workflow_override: "x" },
  ...over,
});

describe("CiTab helpers", () => {
  it("AC36: the outdated label carries exported and current versions", () => {
    expect(stateLabel(inst({ state: "outdated", exported_version: 2, current_version: 5 }))).toEqual({
      key: "outdated",
      values: { exported: 2, current: 5 },
    });
  });

  it("AC42: the replaced label names the replacing agent", () => {
    expect(stateLabel(inst({ state: "replaced", replaced_by_agent_name: "Perf" })).values).toEqual({ agent: "Perf" });
  });

  it("AC34: states map to their label key and tone", () => {
    expect(stateLabel(inst({ state: "pr_open" })).key).toBe("prOpen");
    expect(stateLabel(inst({ state: "pr_closed" })).key).toBe("prClosed");
    expect(stateTone("active")).toBe("ok");
    expect(stateTone("outdated")).toBe("warn");
    expect(stateTone("replaced")).toBe("muted");
  });

  it("AC37: the header button targets the first outdated installation, else the first; choices prefill the wizard", () => {
    const a = inst({ id: "a" });
    const b = inst({ id: "b", state: "outdated" });
    expect(pickUpdateTarget([a, b])?.id).toBe("b");
    expect(pickUpdateTarget([a])?.id).toBe("a");
    expect(pickUpdateTarget([])).toBeUndefined();
    expect(toWizardInitial(a)).toEqual({
      repoId: "r1",
      triggers: ["opened"],
      postAs: "pr_comment",
      installMethod: "zip",
      workflowOverride: "x",
    });
  });
});
