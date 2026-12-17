"use client";

import { useTranslations } from "next-intl";
import { SelectInput } from "@devdigest/ui";
import { s } from "../../styles";
import type { PrOption } from "../../helpers";

/** Step 1 — choose the pull request. */
export function PrSelectStep({
  options,
  value,
  onChange,
}: {
  options: PrOption[];
  value: string;
  onChange: (prId: string) => void;
}) {
  const t = useTranslations("multiAgent.configure");
  return (
    <section>
      <div style={s.stepHead}>
        <span style={s.stepNum}>1</span>
        <h2 style={{ ...s.stepTitle, margin: 0 }}>{t("step1")}</h2>
      </div>
      <div style={s.select}>
        <SelectInput value={value} onChange={onChange} options={options} mono={false} />
      </div>
    </section>
  );
}
