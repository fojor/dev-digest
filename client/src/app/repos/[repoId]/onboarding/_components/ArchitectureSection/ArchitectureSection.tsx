"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { OnboardingDiagram } from "@devdigest/shared";
import { Markdown } from "@devdigest/ui";
import { MermaidDiagram } from "@/components/mermaid-diagram";
import { buildMermaid, diagramText } from "./helpers";
import { PATH_CSS, s } from "./styles";

export function ArchitectureSection({
  paragraphs,
  diagram,
}: {
  paragraphs: string[];
  diagram: OnboardingDiagram | null;
}) {
  const t = useTranslations("onboarding");
  const descId = React.useId();
  const unavailable = <p style={s.unavailable}>{t("diagramUnavailable")}</p>;

  return (
    <div style={s.body}>
      <style>{PATH_CSS}</style>
      <div style={s.paragraphs}>
        {paragraphs.map((p, i) => (
          <div key={i} className="dd-onboarding-paragraph">
            <Markdown>{p}</Markdown>
          </div>
        ))}
      </div>
      {diagram ? (
        <>
          <MermaidDiagram chart={buildMermaid(diagram)} fallback={unavailable} describedBy={descId} />
          <p id={descId} style={s.srOnly}>
            {t("diagramAlt", diagramText(diagram, { code: t("diagramKind.code"), external: t("diagramKind.external") }))}
          </p>
        </>
      ) : (
        unavailable
      )}
    </div>
  );
}
