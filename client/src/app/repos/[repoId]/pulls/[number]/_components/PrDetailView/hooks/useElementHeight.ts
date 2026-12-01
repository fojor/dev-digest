"use client";

import React from "react";

/** Measures an element's height (0 until mounted, and where ResizeObserver is missing, e.g. jsdom). */
export function useElementHeight<T extends HTMLElement>(): [React.RefCallback<T>, number] {
  const [el, setEl] = React.useState<T | null>(null);
  const [height, setHeight] = React.useState(0);

  React.useEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => setHeight(el.getBoundingClientRect().height);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);

  return [setEl, height];
}
