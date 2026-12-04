"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { DownstreamImpact, PrBlastRadius } from "@devdigest/shared";
import { NODE_HEIGHT } from "./constants";
import { edgePath, layoutGraph, type GraphNode } from "./helpers";
import { s } from "./styles";

interface BlastGraphProps {
  downstream: DownstreamImpact[];
  factsByFile: PrBlastRadius["facts_by_file"];
}

const STROKE: Record<GraphNode["column"], string> = {
  symbol: "var(--accent)",
  caller: "var(--border-strong)",
  endpoint: "var(--accent)",
};

/** Pure-SVG graph: changed symbols → callers → endpoints, with real edges. */
export function BlastGraph({ downstream, factsByFile }: BlastGraphProps) {
  const t = useTranslations("blast");
  if (downstream.length === 0) return <div style={s.empty}>{t("graph.empty")}</div>;

  const layout = layoutGraph(downstream, factsByFile, (count) => t("graph.more", { count }));
  const byId = new Map(layout.nodes.map((n) => [n.id, n]));

  return (
    <div>
      <div style={s.scroll}>
        <svg
          role="img"
          aria-label={t("graph.ariaLabel")}
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
        >
          {layout.edges.map((e) => {
            const a = byId.get(e.from);
            const b = byId.get(e.to);
            if (!a || !b) return null;
            return (
              <path
                key={`${e.from}>${e.to}`}
                d={edgePath(a, b)}
                fill="none"
                strokeWidth={1.5}
                stroke={e.weak ? "var(--border)" : "var(--border-strong)"}
              />
            );
          })}
          {layout.nodes.map((n) => (
            <g key={n.id}>
              <title>{n.title}</title>
              <rect
                x={n.x}
                y={n.y - NODE_HEIGHT / 2}
                width={n.w}
                height={NODE_HEIGHT}
                rx={6}
                fill="var(--bg-elevated)"
                stroke={n.kind === "more" ? "var(--border)" : STROKE[n.column]}
                strokeWidth={1.25}
              />
              <text
                className="mono"
                x={n.x + n.w / 2}
                y={n.y}
                textAnchor="middle"
                dominantBaseline="central"
                style={n.kind === "more" ? s.textMuted : s.text}
              >
                {n.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <div style={s.legend}>
        <span style={s.legendItem}>
          <span style={s.dotChanged}>●</span> {t("legend.changed")}
        </span>
        <span style={s.legendItem}>
          <span style={s.dotCallers}>●</span> {t("legend.callers")}
        </span>
        <span style={s.legendItem}>
          <span style={s.dotEndpoints}>●</span> {t("legend.endpoints")}
        </span>
      </div>
    </div>
  );
}
