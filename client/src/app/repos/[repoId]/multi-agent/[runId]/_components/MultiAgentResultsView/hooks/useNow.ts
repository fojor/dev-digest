"use client";

import React from "react";
import { TICK_MS } from "@/app/repos/[repoId]/multi-agent/[runId]/constants";

/** Current time in ms; ticks every second while `active` (elapsed time of a running run). */
export function useNow(active: boolean): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}
