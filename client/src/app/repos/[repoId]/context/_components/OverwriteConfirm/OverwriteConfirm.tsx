/* OverwriteConfirm — "a file with this path already exists — replace it?" */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";

export function OverwriteConfirm({ path, onConfirm, onCancel }: { path: string; onConfirm: () => void; onCancel: () => void }) {
  const t = useTranslations("context");
  return (
    <Modal
      width={460}
      title={t("overwrite.title")}
      onClose={onCancel}
      footer={
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <Button kind="ghost" onClick={onCancel}>
            {t("overwrite.cancel")}
          </Button>
          <Button kind="danger" onClick={onConfirm}>
            {t("overwrite.confirm")}
          </Button>
        </div>
      }
    >
      <div style={{ padding: "16px 24px", fontSize: 14 }}>
        <p style={{ margin: "0 0 8px" }}>{t("overwrite.body")}</p>
        <span className="mono" style={{ fontSize: 13 }}>
          {path}
        </span>
      </div>
    </Modal>
  );
}
