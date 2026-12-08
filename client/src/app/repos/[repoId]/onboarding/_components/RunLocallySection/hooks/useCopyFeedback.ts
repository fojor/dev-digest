"use client";

import React from "react";

const COPIED_MS = 2_000;

/** Copy text to the clipboard and report which key was copied for 2 s. */
export function useCopyFeedback(): { copiedKey: string | null; copy: (key: string, text: string) => void } {
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = (key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopiedKey(null), COPIED_MS);
    });
  };

  return { copiedKey, copy };
}
