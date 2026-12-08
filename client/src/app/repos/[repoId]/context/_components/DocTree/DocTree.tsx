/* DocTree — the repo's documents grouped by folder: file icon + one-line name
   (full path in the title). "uncommitted" is a text badge (never colour alone);
   type and size live in the preview header. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { TreeFolder } from "../../helpers";
import { s } from "./styles";

export function DocTree({
  folders,
  selected,
  onSelect,
}: {
  folders: TreeFolder[];
  selected: string | null;
  onSelect: (path: string) => void;
}) {
  const t = useTranslations("context");
  return (
    <nav aria-label={t("tree.label")} style={s.tree}>
      {folders.map((f) => (
        <section key={f.folder} style={s.folder}>
          <div className="mono" style={s.folderName}>
            {f.folder || t("tree.rootFolder")}
          </div>
          <ul style={s.list}>
            {f.docs.map((d) => (
              <li key={d.path}>
                <button
                  type="button"
                  aria-current={d.path === selected ? "true" : undefined}
                  onClick={() => onSelect(d.path)}
                  style={s.item(d.path === selected)}
                >
                  <Icon.FileText size={13} style={s.icon} />
                  <span className="mono" style={s.name} title={d.path}>
                    {d.path.slice(d.folder ? d.folder.length + 1 : 0)}
                  </span>
                  {d.uncommitted && (
                    <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
                      {t("uncommitted")}
                    </Badge>
                  )}
                  {!d.readable && <span style={s.meta}>{t("unreadable")}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  );
}
