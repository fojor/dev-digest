/* RunReviewDropdown — the "Run Review" trigger and its agent picker popover.
   Ticked agents start one multi-agent run (POST /pulls/:id/multi-agent-runs); on success the
   results page opens. The vendored Dropdown closes on item click, so the picker is its own popover. */
"use client";

import React from "react";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { useAgents } from "@/lib/hooks/agents";
import { useAgentEstimates, useStartMultiAgentRun } from "@/lib/hooks/multi-agent";
import { activeRunIdFromError, multiAgentResultsHref } from "@/lib/multi-agent";
import { AgentPicker } from "./_components/AgentPicker";
import { usePopover } from "./_components/AgentPicker/hooks/usePopover";

export function RunReviewDropdown({
  prId,
  size = "sm",
  kind = "primary",
  warnMerged = false,
  onRunStart,
  onRunsStarted,
  onRunSettled,
}: {
  prId: string;
  size?: "sm" | "md" | "lg";
  kind?: "primary" | "secondary";
  /** PR is already merged/closed — dim the trigger and warn, but still allow. */
  warnMerged?: boolean;
  /** Fired the moment a run is kicked off (before it completes). */
  onRunStart?: () => void;
  onRunsStarted?: (runIds: string[]) => void;
  /** Fired when the run request settles (success or error). */
  onRunSettled?: () => void;
}) {
  const t = useTranslations("prReview");
  const router = useRouter();
  const { repoId } = useParams<{ repoId: string }>();
  const { data: agents } = useAgents();
  const { data: estimates } = useAgentEstimates();
  const start = useStartMultiAgentRun();
  const [open, setOpen] = React.useState(false);
  const [activeRunId, setActiveRunId] = React.useState<string | null>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLSpanElement>(null);

  const close = React.useCallback(() => {
    setOpen(false);
    triggerRef.current?.querySelector("button")?.focus();
  }, []);
  usePopover(open, containerRef, close);

  const run = async (agentIds: string[]) => {
    if (start.isPending) return;
    setActiveRunId(null);
    onRunStart?.();
    try {
      const res = await start.mutateAsync({ prId, agentIds });
      onRunsStarted?.(res.runs.map((r) => r.run_id));
      setOpen(false);
      router.push(multiAgentResultsHref(repoId, res.id));
    } catch (err) {
      const id = activeRunIdFromError(err);
      // Other failures are already surfaced by the global mutation error toast.
      if (id) setActiveRunId(id);
    } finally {
      onRunSettled?.();
    }
  };

  return (
    <div ref={containerRef} style={{ position: "relative", display: "inline-block" }}>
      <span
        ref={triggerRef}
        title={warnMerged ? t("runReview.mergedTooltip") : undefined}
        style={warnMerged ? { opacity: 0.6 } : undefined}
      >
        <Button
          kind={kind}
          size={size}
          iconRight="ChevronDown"
          icon="Sparkles"
          loading={start.isPending}
          onClick={() => setOpen((o) => !o)}
        >
          {start.isPending ? t("runReview.running") : t("runReview.runReview")}
        </Button>
      </span>
      {open && (
        <AgentPicker
          agents={agents ?? []}
          estimates={estimates}
          warnMerged={warnMerged}
          pending={start.isPending}
          activeRunHref={activeRunId ? multiAgentResultsHref(repoId, activeRunId) : null}
          onRun={run}
        />
      )}
    </div>
  );
}
