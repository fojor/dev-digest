import type { ContextDocListLabels } from "./types";

/** next-intl translator for the caller's `context` namespace. */
export type Translate = (key: string, values?: Record<string, string | number>) => string;

/** Build the list's labels from the caller-owned `context` namespace (docList.* / types.* / tokens). */
export function buildDocListLabels(t: Translate): ContextDocListLabels {
  return {
    filterPlaceholder: t("docList.filterPlaceholder"),
    noMatch: t("docList.noMatch"),
    empty: t("docList.empty"),
    dragHandle: (path) => t("docList.dragHandle", { path }),
    preview: t("docList.preview"),
    previewAria: (path) => t("docList.previewAria", { path }),
    loading: t("docList.loading"),
    loadError: t("docList.loadError"),
    tokens: (count) => t("tokens", { count }),
    via: (skill) => t("docList.via", { skill }),
    uncountable: t("docList.uncountable"),
    types: {
      specs: t("types.specs"),
      docs: t("types.docs"),
      insights: t("types.insights"),
      other: t("types.other"),
    },
    states: { outside_roots: t("docList.outsideRoots"), missing: t("docList.missing") },
  };
}
