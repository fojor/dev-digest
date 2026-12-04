/* Project Context page — /repos/:repoId/context. A full-height split under the top
   bar: left the document tree with an icon toolbar (Refresh, New document, Upload,
   Edit roots), right the preview. The Docs are only listed — attaching them
   to agents and skills happens in their editors. */
"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { useContextListing, useRefreshContext } from "@/lib/hooks/project-context";
import { useToast } from "@/lib/toast";
import { ContextSidebar } from "../ContextSidebar";
import { DocPreview } from "../DocPreview";
import { NewDocModal } from "../NewDocModal";
import { RootsEditor } from "../RootsEditor";
import { UploadDocsModal } from "../UploadDocsModal";
import { s } from "./styles";

type Dialog = "new" | "upload" | "roots" | null;

export function ProjectContextView() {
  const t = useTranslations("context");
  const tShell = useTranslations("shell");
  const toast = useToast();
  const { repoId } = useParams<{ repoId: string }>();
  const { repos } = useActiveRepo();
  const repoMissing = useRepoNotFound(repoId);
  const listing = useContextListing(repoId);
  const refresh = useRefreshContext(repoId);
  const [selectedPath, setSelectedPath] = React.useState<string | null>(null);
  const [dialog, setDialog] = React.useState<Dialog>(null);

  const repoName = repos.find((r) => r.id === repoId)?.full_name ?? t("repoFallback");
  const crumb = [{ label: repoName, mono: true }, { label: tShell("nav.context") }];

  if (repoMissing) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  const data = listing.data;
  const docs = data?.docs ?? [];
  const selected = docs.find((d) => d.path === selectedPath) ?? null;
  const defaultFolder = selected?.folder ?? "";
  const hasDocs = docs.length > 0;
  const onRefresh = () => refresh.mutate(undefined, { onError: () => toast.error(t("refreshError")) });

  const body = (() => {
    if (listing.isLoading) {
      return (
        <div style={s.fill}>
          <Skeleton height={240} />
        </div>
      );
    }
    if (listing.isError || !data) {
      return (
        <div style={s.fill}>
          <ErrorState title={t("loadError")} onRetry={() => void listing.refetch()} />
        </div>
      );
    }
    if (data.status === "not_ready") {
      return (
        <div style={s.fill}>
          <div style={s.notReady}>
            <h2 style={{ fontSize: 16, margin: "0 0 6px" }}>{t("notReady")}</h2>
            <p style={{ margin: 0, fontSize: 13 }}>{t("notReadyHint")}</p>
          </div>
        </div>
      );
    }
    return (
      <>
        <ContextSidebar
          roots={data.roots}
          docs={docs}
          scannedAt={data.scanned_at}
          selected={selected?.path ?? null}
          refreshing={refresh.isPending}
          onSelect={setSelectedPath}
          onRefresh={onRefresh}
          onOpenDialog={setDialog}
        />
        <div style={s.right}>
          {hasDocs ? (
            <DocPreview repoId={repoId} doc={selected} />
          ) : (
            <div style={s.fill}>
              <EmptyState icon="FileText" title={t("empty.title")} body={t("empty.body", { roots: data.roots.join(", ") })} />
            </div>
          )}
        </div>
      </>
    );
  })();

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>{body}</div>
      {dialog === "new" && (
        <NewDocModal repoId={repoId} defaultFolder={defaultFolder} onClose={() => setDialog(null)} onCreated={setSelectedPath} />
      )}
      {dialog === "upload" && <UploadDocsModal repoId={repoId} defaultFolder={defaultFolder} onClose={() => setDialog(null)} />}
      {dialog === "roots" && data && <RootsEditor repoId={repoId} roots={data.roots} onClose={() => setDialog(null)} />}
    </AppShell>
  );
}
