"use client";

import { useEffect } from "react";
import { useCiSync } from "@/lib/hooks/ci";

export const CI_AUTO_SYNC_MS = 120_000;

/** Syncs CI runs from GitHub on mount and every 120 s while mounted (NFR4). Returns the sync mutation for the Refresh button. */
export function useAutoSync() {
  const sync = useCiSync();
  const { mutate } = sync;
  useEffect(() => {
    mutate({});
    const timer = setInterval(() => mutate({}), CI_AUTO_SYNC_MS);
    return () => clearInterval(timer);
  }, [mutate]);
  return sync;
}
