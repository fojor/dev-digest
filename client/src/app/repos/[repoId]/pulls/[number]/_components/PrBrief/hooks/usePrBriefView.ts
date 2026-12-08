"use client";

import React from "react";
import { useGenerateBrief, usePrBrief } from "@/lib/hooks/brief";
import { briefStatus, currentFailure, failureReasonKey, isOutdated, shouldAutoRun } from "../helpers";
import type { BriefView } from "../types";

/**
 * Composes the brief query and the generate mutation into one view for the Overview block.
 * Auto rule (E22): the server says whether an automatic run is allowed; this hook decides once
 * per mount, on the first result fetched after mount, so a head synced while the tab is open
 * never starts a run. The same first successful result latches `visible` (AC37, AC41): hidden
 * while pending or failed, then the server's `model_key_configured` for the rest of the mount;
 * the auto run additionally needs a configured key (AC38).
 */
export function usePrBriefView(prId: string | null, headSha: string): BriefView {
  const query = usePrBrief(prId);
  const mutation = useGenerateBrief(prId);
  const { mutate } = mutation;
  const decided = React.useRef(false);
  // Per-mount decision (set once), not a copy of query data: later refetches and the POST response never flip it (E31).
  const [visible, setVisible] = React.useState(false);

  const { data, isFetchedAfterMount, isError } = query;
  React.useEffect(() => {
    if (decided.current || !isFetchedAfterMount || isError || !data) return;
    decided.current = true;
    setVisible(data.model_key_configured);
    if (shouldAutoRun(data)) mutate("auto");
  }, [isFetchedAfterMount, isError, data, mutate]);

  const trigger = mutation.isPending ? (mutation.variables ?? "user") : (data?.generating?.trigger ?? null);
  const brief = data?.brief ?? null;
  const status = briefStatus({ loaded: !!data, hasBrief: !!brief, trigger });
  const head = data?.head_sha ?? headSha;

  const serverFailure = currentFailure(data);
  const failureKey = trigger
    ? null
    : mutation.isError
      ? failureReasonKey(null, mutation.error)
      : serverFailure
        ? failureReasonKey(serverFailure.reason)
        : null;

  return {
    status,
    visible,
    brief,
    headSha: head,
    outdated: isOutdated(brief, head, trigger != null),
    failureKey,
    busy: trigger != null,
    trigger,
    generate: () => mutate("user"),
  };
}
