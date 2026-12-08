"use client";

import React from "react";

/** Id of the section currently in view (the first id until an observer entry says otherwise). */
export function useActiveSection(ids: readonly string[]): string | undefined {
  const [active, setActive] = React.useState<string | undefined>(undefined);
  const key = ids.join("|");

  React.useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const list = key ? key.split("|") : [];
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        }
        const first = list.find((id) => visible.has(id));
        if (first) setActive(first);
      },
      { rootMargin: "0px 0px -60% 0px" },
    );
    for (const id of list) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [key]);

  return active ?? ids[0];
}
