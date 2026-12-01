"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { blastQueries } from "@/lib/hooks/blast";
import { useRepoIntelStatus, useResyncRepoIntel } from "@/lib/hooks/repo-intel";
import { RESYNC_POLL_TIMEOUT_MS } from "../constants";
import { resyncSettled, type IndexMarker } from "../helpers";

/**
 * Resync the repo index, then poll its state until the index row changes and
 * refetch the blast map. Polling stops after RESYNC_POLL_TIMEOUT_MS.
 */
export function useBlastResync(repoId: string, prId: string | null) {
  const qc = useQueryClient();
  const resync = useResyncRepoIntel(repoId);
  const [polling, setPolling] = useState(false);
  const status = useRepoIntelStatus(repoId, polling);
  const before = useRef<IndexMarker | null>(null);
  const state = status.data;

  useEffect(() => {
    if (!polling) return;
    if (resyncSettled(before.current, state)) {
      setPolling(false);
      if (prId) qc.invalidateQueries({ queryKey: blastQueries.forPull(prId).queryKey });
      return;
    }
    const timer = setTimeout(() => setPolling(false), RESYNC_POLL_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [polling, state, prId, qc]);

  const start = () => {
    before.current = state ? { updatedAt: state.updatedAt, lastIndexedSha: state.lastIndexedSha } : null;
    setPolling(true);
    resync.mutate(undefined, { onError: () => setPolling(false) });
  };

  return { start, pending: resync.isPending || polling };
}
