/* NewDocModal — write a new Markdown document into the working copy (no commit).
   An existing path asks "replace it?" and resends with overwrite; a refused path
   shows the server's reason. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, FormField, Modal, TextInput } from "@devdigest/ui";
import { useCreateContextDoc } from "@/lib/hooks/project-context";
import { MAX_UPLOAD_BYTES } from "../../constants";
import { classifyWriteError, describeWriteError, formatLimit, overLimit } from "../../helpers";
import { OverwriteConfirm } from "../OverwriteConfirm";
import { s } from "./styles";

export function NewDocModal({
  repoId,
  defaultFolder,
  onClose,
  onCreated,
}: {
  repoId: string;
  defaultFolder: string;
  onClose: () => void;
  onCreated: (path: string) => void;
}) {
  const t = useTranslations("context");
  const create = useCreateContextDoc(repoId);
  const [folder, setFolder] = React.useState(defaultFolder);
  const [name, setName] = React.useState("");
  const [content, setContent] = React.useState("");
  const [problem, setProblem] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState(false);

  const send = (overwrite: boolean) => {
    setProblem(null);
    setConfirming(false);
    create.mutate(
      { folder: folder.trim(), name: name.trim(), content, ...(overwrite ? { overwrite: true } : {}) },
      {
        onSuccess: (doc) => {
          // Reset the form so a re-open never shows the previous values.
          setFolder(defaultFolder);
          setName("");
          setContent("");
          setProblem(null);
          onCreated(doc.path);
          onClose();
        },
        onError: (err) => {
          const c = classifyWriteError(err);
          if (c.kind === "exists") setConfirming(true);
          else setProblem(describeWriteError(c, t, formatLimit(MAX_UPLOAD_BYTES)));
        },
      },
    );
  };

  const submit = () => {
    if (!name.trim()) return setProblem(t("newDoc.nameRequired"));
    if (overLimit(content, MAX_UPLOAD_BYTES)) return setProblem(t("rejected.tooLarge", { limit: formatLimit(MAX_UPLOAD_BYTES) }));
    send(false);
  };

  return (
    <>
      <Modal
        width={640}
        title={t("newDoc.title")}
        onClose={onClose}
        footer={
          <div style={s.footer}>
            <Button kind="ghost" onClick={onClose}>
              {t("newDoc.cancel")}
            </Button>
            <Button kind="primary" icon="Plus" onClick={submit} disabled={create.isPending}>
              {create.isPending ? t("newDoc.creating") : t("newDoc.create")}
            </Button>
          </div>
        }
      >
        <div style={s.body}>
          <FormField label={t("newDoc.folder")} hint={t("newDoc.folderHint")}>
            <TextInput mono value={folder} onChange={setFolder} aria-label={t("newDoc.folder")} />
          </FormField>
          <FormField label={t("newDoc.name")} required>
            <TextInput mono value={name} onChange={setName} placeholder={t("newDoc.namePlaceholder")} aria-label={t("newDoc.name")} />
          </FormField>
          <FormField label={t("newDoc.content")}>
            <textarea
              className="mono"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={10}
              aria-label={t("newDoc.content")}
              style={s.textarea}
            />
          </FormField>
          <p style={s.hint}>{t("newDoc.hint")}</p>
          {problem && (
            <span role="alert" style={s.error}>
              {problem}
            </span>
          )}
        </div>
      </Modal>
      {confirming && (
        <OverwriteConfirm
          path={[folder.trim(), name.trim()].filter(Boolean).join("/")}
          onConfirm={() => send(true)}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}
