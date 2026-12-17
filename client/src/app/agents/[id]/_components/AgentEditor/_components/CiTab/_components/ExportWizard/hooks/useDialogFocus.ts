"use client";

import React from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Dialog focus management (NFR7): focus moves into the dialog on open, Tab / Shift+Tab cycle
 * inside it, Escape closes it, and focus returns to the opener on close.
 * Spread `containerProps` on a wrapper element around the dialog.
 */
export function useDialogFocus({ onClose, returnFocusTo }: { onClose: () => void; returnFocusTo?: HTMLElement | null }) {
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const first = ref.current?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    return () => returnFocusTo?.focus();
  }, [returnFocusTo]);

  const onKeyDown = React.useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !ref.current) return;
      const items = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const firstItem = items[0]!;
      const lastItem = items[items.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && (active === firstItem || !ref.current.contains(active))) {
        e.preventDefault();
        lastItem.focus();
      } else if (!e.shiftKey && (active === lastItem || !ref.current.contains(active))) {
        e.preventDefault();
        firstItem.focus();
      }
    },
    [onClose]
  );

  return { ref, onKeyDown };
}
