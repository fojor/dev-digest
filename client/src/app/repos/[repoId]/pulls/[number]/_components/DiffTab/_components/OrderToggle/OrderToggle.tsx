import React from "react";
import type { DiffOrder } from "../../constants";
import { s } from "./styles";

/** Segmented "Smart order | Original order" switch. Labels arrive translated. */
export function OrderToggle({
  value,
  onChange,
  labels,
}: {
  value: DiffOrder;
  onChange: (next: DiffOrder) => void;
  labels: Record<DiffOrder, string>;
}) {
  const options: DiffOrder[] = ["grouped", "original"];
  return (
    <div role="group" style={s.root}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={value === o}
          style={s.option(value === o)}
          onClick={() => onChange(o)}
        >
          {labels[o]}
        </button>
      ))}
    </div>
  );
}
