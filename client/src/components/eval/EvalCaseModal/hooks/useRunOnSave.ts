"use client";

import { useCallback, useState } from "react";
import { RUN_ON_SAVE_KEY } from "../constants";

function read(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(RUN_ON_SAVE_KEY) === "1";
  } catch {
    return false;
  }
}

/** "Run on save" preference, remembered in localStorage; off by default (AC-59). */
export function useRunOnSave(): readonly [boolean, (on: boolean) => void] {
  const [on, setOn] = useState<boolean>(read);
  const set = useCallback((next: boolean) => {
    setOn(next);
    try {
      window.localStorage.setItem(RUN_ON_SAVE_KEY, next ? "1" : "0");
    } catch {
      /* storage unavailable: the preference lasts for this session only */
    }
  }, []);
  return [on, set] as const;
}
