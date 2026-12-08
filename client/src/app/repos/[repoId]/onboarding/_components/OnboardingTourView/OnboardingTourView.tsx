/* Onboarding Tour page — /repos/:repoId/onboarding. Shows the saved tour (or the empty
   state), runs Generate / Regenerate and follows the server's generation state by polling. */
"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useRepoNotFound } from "@/lib/repo-context";
import { useGenerateOnboarding, useOnboardingTour } from "@/lib/hooks/onboarding";
import { TOUR_SECTIONS } from "../../constants";
import { ArchitectureSection } from "../ArchitectureSection";
import { FileListSection } from "../FileListSection";
import { FirstTasksSection } from "../FirstTasksSection";
import { OnThisPage } from "../OnThisPage";
import { RunLocallySection } from "../RunLocallySection";
import { TourCard } from "../TourCard";
import { TourNotices } from "../TourNotices";
import { isRepoNotFound, pageState, primaryAction, subtitleOf } from "./helpers";
import { s } from "./styles";

const SKELETON_CARDS = 3;

export function OnboardingTourView() {
  const t = useTranslations("onboarding");
  const tShell = useTranslations("shell");
  const { repoId } = useParams<{ repoId: string }>();
  const repoMissing = useRepoNotFound(repoId);
  const { data: view, isLoading, isError, error, refetch } = useOnboardingTour(repoId);
  const generate = useGenerateOnboarding(repoId);

  const crumb = [{ label: view?.repo_full_name ?? t("title"), mono: true }, { label: tShell("nav.onboarding-tour") }];

  if (repoMissing || (isError && isRepoNotFound(error))) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  if (isLoading || (isError && !view)) {
    return (
      <AppShell crumb={crumb}>
        <div style={s.page}>
          {isError ? (
            <ErrorState title={t("loadError.title")} onRetry={() => refetch()} fullScreen />
          ) : (
            <div data-testid="onboarding-loading" aria-busy="true" style={s.loading}>
              {Array.from({ length: SKELETON_CARDS }).map((_, i) => (
                <Skeleton key={i} height={96} />
              ))}
            </div>
          )}
        </div>
      </AppShell>
    );
  }
  if (!view) return null;

  const { showTour, empty } = pageState(view);
  const action = primaryAction(view);
  const busy = action.label === "generating" || action.label === "regenerating";
  const disabled = action.disabled || generate.isPending;
  const start = () => generate.mutate();
  const actionLabel = {
    generate: t("generate.cta"),
    generating: t("generate.generating"),
    regenerate: t("regenerate"),
    regenerating: t("regenerating"),
  }[action.label];
  const tour = view.tour;
  const subtitle = tour ? subtitleOf(tour, Date.now()) : null;

  const header = (
    <div style={s.pageHeader}>
      <div>
        <h1 style={s.title}>
          {t("headingPrefix")}
          <span className="mono" style={s.repoName}>
            {view.repo_name}
          </span>
        </h1>
        {subtitle && (
          <p style={s.subtitle}>
            {t("subtitle", { count: subtitle.count, ago: t(`ago.${subtitle.ago.key}`, { n: subtitle.ago.n }) })}
            {subtitle.partial ? t("partialSuffix") : ""}
          </p>
        )}
      </div>
      {tour && (
        <div style={s.headerActions}>
          <Button icon="RefreshCw" onClick={start} disabled={disabled} loading={busy}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
  const notices = <TourNotices view={view} disabled={disabled} onGenerate={start} />;

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        {!(showTour && tour) && (
          <>
            {header}
            {notices}
          </>
        )}

        {empty && (
          <div style={s.empty}>
            <h2 style={s.emptyTitle}>{t("generate.title")}</h2>
            <p style={s.emptyBody}>{t("generate.body")}</p>
            <Button kind="primary" icon="Sparkles" onClick={start} disabled={disabled} loading={busy}>
              {actionLabel}
            </Button>
          </div>
        )}

        {showTour && tour && (
          <div style={s.layout}>
            <OnThisPage items={TOUR_SECTIONS.map((sec) => ({ id: sec.id, title: t(`sections.${sec.key}`) }))} />
            <div style={s.content}>
              {header}
              {notices}
              <div style={s.cards}>
              {TOUR_SECTIONS.map((sec) => {
                const title = t(`sections.${sec.key}`);
                const card = { id: sec.id, title, icon: sec.icon };
                switch (sec.key) {
                  case "architecture":
                    return (
                      <TourCard key={sec.id} {...card} failed={tour.architecture.status === "failed"}>
                        {tour.architecture.status === "ok" && (
                          <ArchitectureSection paragraphs={tour.architecture.paragraphs} diagram={tour.architecture.diagram} />
                        )}
                      </TourCard>
                    );
                  case "criticalPaths":
                    return (
                      <TourCard key={sec.id} {...card} failed={tour.critical_paths.status === "failed"}>
                        {tour.critical_paths.status === "ok" && (
                          <FileListSection items={tour.critical_paths.items} repoFullName={view.repo_full_name} sha={tour.commit_sha} />
                        )}
                      </TourCard>
                    );
                  case "runLocally":
                    return (
                      <TourCard key={sec.id} {...card} failed={tour.run_locally.status === "failed"}>
                        {tour.run_locally.status === "ok" && <RunLocallySection items={tour.run_locally.items} />}
                      </TourCard>
                    );
                  case "readingPath":
                    return (
                      <TourCard key={sec.id} {...card} failed={tour.reading_path.status === "failed"}>
                        {tour.reading_path.status === "ok" && (
                          <FileListSection
                            items={tour.reading_path.items}
                            repoFullName={view.repo_full_name}
                            sha={tour.commit_sha}
                            numbered
                          />
                        )}
                      </TourCard>
                    );
                  default:
                    return (
                      <TourCard key={sec.id} {...card}>
                        <FirstTasksSection />
                      </TourCard>
                    );
                }
              })}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
