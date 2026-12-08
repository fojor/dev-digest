/* UploadDocsModal — upload one or more .md files into a folder of the working
   copy (no commit). Files go one by one; a conflicting path asks to replace it.
   Files over 1 MB are refused before sending, naming the limit. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, FormField, Modal, TextInput } from "@devdigest/ui";
import { useCreateContextDoc } from "@/lib/hooks/project-context";
import { MAX_UPLOAD_BYTES } from "../../constants";
import { classifyWriteError, describeWriteError, formatLimit, isMdName, overLimit } from "../../helpers";
import { OverwriteConfirm } from "../OverwriteConfirm";
import { readFileText, type UploadResult } from "./helpers";
import { s } from "./styles";

export function UploadDocsModal({
  repoId,
  defaultFolder,
  onClose,
}: {
  repoId: string;
  defaultFolder: string;
  onClose: () => void;
}) {
  const t = useTranslations("context");
  const create = useCreateContextDoc(repoId);
  const [folder, setFolder] = React.useState(defaultFolder);
  const [files, setFiles] = React.useState<File[]>([]);
  const [results, setResults] = React.useState<UploadResult[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [conflict, setConflict] = React.useState<{ path: string; answer: (replace: boolean) => void } | null>(null);
  const [empty, setEmpty] = React.useState(false);

  const limit = formatLimit(MAX_UPLOAD_BYTES);
  const askReplace = (path: string) =>
    new Promise<boolean>((resolve) => setConflict({ path, answer: (v) => { setConflict(null); resolve(v); } }));

  const uploadOne = async (file: File): Promise<UploadResult> => {
    const name = file.name;
    if (!isMdName(name)) return { name, status: "failed", reason: t("upload.notMd", { name }) };
    if (file.size > MAX_UPLOAD_BYTES) return { name, status: "failed", reason: t("upload.tooLarge", { name, limit }) };
    const content = await readFileText(file);
    if (overLimit(content, MAX_UPLOAD_BYTES)) return { name, status: "failed", reason: t("upload.tooLarge", { name, limit }) };
    const input = { folder: folder.trim(), name, content };
    try {
      await create.mutateAsync(input);
      return { name, status: "uploaded" };
    } catch (err) {
      const c = classifyWriteError(err);
      if (c.kind === "exists") {
        const path = [input.folder, name].filter(Boolean).join("/");
        if (!(await askReplace(path))) return { name, status: "skipped" };
        try {
          await create.mutateAsync({ ...input, overwrite: true });
          return { name, status: "uploaded" };
        } catch (e2) {
          return { name, status: "failed", reason: describeWriteError(classifyWriteError(e2), t, limit) };
        }
      }
      return { name, status: "failed", reason: describeWriteError(c, t, limit) };
    }
  };

  const submit = async () => {
    if (files.length === 0) return setEmpty(true);
    setEmpty(false);
    setBusy(true);
    setResults([]);
    for (const file of files) {
      const r = await uploadOne(file);
      setResults((prev) => [...prev, r]);
    }
    setBusy(false);
  };

  const line = (r: UploadResult) =>
    r.status === "uploaded"
      ? t("upload.done", { name: r.name })
      : r.status === "skipped"
        ? t("upload.skipped", { name: r.name })
        : r.reason ?? t("upload.failed", { name: r.name, reason: t("rejected.other") });

  return (
    <>
      <Modal
        width={560}
        title={t("upload.title")}
        onClose={onClose}
        footer={
          <div style={s.footer}>
            <Button kind="ghost" onClick={onClose}>
              {results.length > 0 && !busy ? t("upload.close") : t("upload.cancel")}
            </Button>
            <Button kind="primary" icon="Upload" onClick={() => void submit()} disabled={busy}>
              {busy ? t("upload.uploading") : t("upload.submit")}
            </Button>
          </div>
        }
      >
        <div style={s.body}>
          <FormField label={t("upload.folder")} hint={t("newDoc.folderHint")}>
            <TextInput mono value={folder} onChange={setFolder} aria-label={t("upload.folder")} />
          </FormField>
          <FormField label={t("upload.files")} hint={t("newDoc.hint")}>
            <input
              type="file"
              multiple
              accept=".md,text/markdown"
              aria-label={t("upload.files")}
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            />
          </FormField>
          {empty && (
            <span role="alert" style={s.error}>
              {t("upload.noFiles")}
            </span>
          )}
          {results.length > 0 && (
            <ul style={s.results} aria-live="polite">
              {results.map((r) => (
                <li key={r.name} style={r.status === "uploaded" ? s.ok : r.status === "failed" ? s.error : s.muted}>
                  {line(r)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Modal>
      {conflict && (
        <OverwriteConfirm path={conflict.path} onConfirm={() => conflict.answer(true)} onCancel={() => conflict.answer(false)} />
      )}
    </>
  );
}
