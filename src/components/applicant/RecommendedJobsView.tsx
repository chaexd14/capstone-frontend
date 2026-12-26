"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, MapPin, Search } from "lucide-react";
import type { Application } from "@/types/application";
import type { Job } from "@/types/job";
import { ApiError, fetchApi, type PaginatedResponse } from "@/lib/api";
import { formatSalary } from "@/lib/salary";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, Skeleton, Spinner } from "@/components/ui/feedback";
import { PageHeader, PageHeaderActions, PageHeaderDescription, PageHeaderTitle } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { StatusBadge, type StatusBadgeProps } from "@/components/ui/status-badge";

type FitRating = "STRONG" | "GOOD" | "POTENTIAL";

interface Recommendation {
  job: Pick<Job, "id" | "title" | "department" | "company_name" | "location" | "employment_type" | "salary_min" | "salary_max">;
  fit_rating: FitRating;
  reasons: string[];
  considerations: string[];
}

interface RecommendationResponse extends PaginatedResponse<Recommendation> {
  profile_available: boolean;
}

const RATINGS: Record<FitRating, { label: string; status: NonNullable<StatusBadgeProps["status"]> }> = {
  STRONG: { label: "Strong fit", status: "success" },
  GOOD: { label: "Good fit", status: "info" },
  POTENTIAL: { label: "Potential fit", status: "warning" },
};

interface RecommendedJobsViewProps {
  application: Application;
  appliedJobIds: ReadonlySet<number>;
  onBack: () => void;
  onExplore: () => void;
  onOpenJobDetails: (job: Job) => void;
}

export function RecommendedJobsView({ application, appliedJobIds, onBack, onExplore, onOpenJobDetails }: RecommendedJobsViewProps) {
  const headingRef = useRef<HTMLDivElement>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [results, setResults] = useState<Recommendation[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [profileAvailable, setProfileAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openingJob, setOpeningJob] = useState<number | null>(null);
  const [detailError, setDetailError] = useState<{ id: number; message: string } | null>(null);

  useEffect(() => {
    headingRef.current?.focus();
    return () => detailRequest.current?.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const getRecommendations = async () => {
      try {
        const data = await fetchApi<RecommendationResponse>(
          `/applications/${application.id}/suggested-jobs/?page=${page}&page_size=10`,
          { signal: controller.signal, cache: "no-store" },
        );
        if (controller.signal.aborted) return;
        setResults((previous) => page === 1 || !data.profile_available ? data.results : [
          ...previous, ...data.results.filter((item) => !previous.some((old) => old.job.id === item.job.id)),
        ]);
        setHasMore(Boolean(data.next));
        setProfileAvailable(data.profile_available);
      } catch (caught) {
        if (controller.signal.aborted) return;
        setError(caught instanceof ApiError && caught.status < 500 ? caught.message : "We could not find your recommended jobs right now. Please try again.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void getRecommendations();
    return () => controller.abort();
  }, [application.id, page, attempt]);

  const retry = () => {
    setError("");
    setLoading(true);
    setAttempt((value) => value + 1);
  };

  const loadMore = () => {
    if (loading || !hasMore) return;
    setError("");
    setLoading(true);
    setPage((value) => value + 1);
  };

  const viewJob = async (id: number) => {
    if (openingJob !== null) return;
    const controller = new AbortController();
    detailRequest.current = controller;
    setOpeningJob(id);
    setDetailError(null);
    try {
      // Recommended roles may be outside the public job list's currently loaded page.
      const job = await fetchApi<Job>(`/jobs/${id}/`, { signal: controller.signal, cache: "no-store" });
      if (!controller.signal.aborted) {
        if (job.status === "PUBLISHED") onOpenJobDetails(job);
        else setDetailError({ id, message: "This position is no longer available. Explore another recommendation." });
      }
    } catch (caught) {
      if (!controller.signal.aborted) {
        setDetailError({ id, message: caught instanceof ApiError && caught.status === 404
          ? "This position is no longer available. Explore another recommendation."
          : "We could not open this position. Please try again." });
      }
    } finally {
      if (!controller.signal.aborted) setOpeningJob(null);
    }
  };

  const visible = results.filter((item) => !appliedJobIds.has(item.job.id));

  return (
    <div className="space-y-5">
      <Section className="space-y-4">
        <Button type="button" variant="ghost" className="-ml-2" onClick={onBack}>
          <ArrowLeft aria-hidden="true" /> Back to My Applications
        </Button>
        <div ref={headingRef} tabIndex={-1} className="outline-none">
          <PageHeader>
            <div>
              <PageHeaderTitle>Jobs that may be a better fit</PageHeaderTitle>
              <PageHeaderDescription>
                Open roles ranked using qualifications in your submitted resume for {application.job_title || "this application"}. Each employer evaluates new applications separately.
              </PageHeaderDescription>
            </div>
            <PageHeaderActions>
              <Button type="button" variant="outline" onClick={onExplore}>
                <Search aria-hidden="true" /> Explore all roles
              </Button>
            </PageHeaderActions>
          </PageHeader>
        </div>
      </Section>

      {loading && results.length === 0 ? (
        <div aria-busy="true" aria-label="Finding matching jobs" className="space-y-4">
          <p role="status" className="text-sm text-muted-foreground">Finding open positions that match your qualifications…</p>
          {[0, 1, 2].map((item) => (
            <Card key={item} className="space-y-4 p-5 sm:p-6">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-14 w-full" />
            </Card>
          ))}
        </div>
      ) : error && results.length === 0 ? (
        <Card><ErrorState title="Recommendations unavailable" description={error} onAction={retry} /></Card>
      ) : visible.length === 0 && !hasMore ? (
        <Card>
          <EmptyState
            title={profileAvailable ? "No suitable open roles found" : "Resume qualifications unavailable"}
            description={profileAvailable ? "Explore the full job directory for other opportunities, or check back as new roles are posted." : "We need the qualifications from a processed resume to personalize your recommendations. You can still explore all open roles."}
            actionLabel="Explore Open Roles" onAction={onExplore}
          />
        </Card>
      ) : (
        <div className="space-y-4" aria-label="Recommended jobs, ranked by fit">
          {visible.map(({ job, fit_rating, reasons, considerations }) => {
            const rating = RATINGS[fit_rating];
            return (
              <Card key={job.id} className="overflow-hidden">
                <CardHeader className="gap-2 p-5 pb-4 sm:p-6 sm:pb-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <CardTitle className="break-words text-xl">{job.title}</CardTitle>
                      <p className="text-sm font-medium text-muted-foreground">{job.company_name || "TalentMatch"}</p>
                    </div>
                    <StatusBadge status={rating.status} dot>{rating.label}</StatusBadge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5"><MapPin className="size-4 shrink-0" aria-hidden="true" />{job.location || "Location not specified"}</span>
                    {job.employment_type && <span>{job.employment_type}</span>}
                    <span className="font-semibold text-foreground">{formatSalary(job)}</span>
                  </div>
                </CardHeader>
                <CardContent className="grid gap-4 border-y border-border px-5 py-4 sm:grid-cols-2 sm:px-6">
                  <div className="min-w-0 space-y-2">
                    <h3 className="text-sm font-semibold text-foreground">Why it matches</h3>
                    <ul className="space-y-2 text-sm leading-6 text-muted-foreground">
                      {reasons.map((reason) => <li key={reason} className="flex gap-2"><Check className="mt-1 size-4 shrink-0 text-success" aria-hidden="true" /><span className="min-w-0 break-words">{reason}</span></li>)}
                    </ul>
                  </div>
                  <div className="min-w-0 space-y-2">
                    <h3 className="text-sm font-semibold text-foreground">Things to consider</h3>
                    {considerations.length ? (
                      <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
                        {considerations.map((point) => <li key={point} className="break-words">{point}</li>)}
                      </ul>
                    ) : <p className="text-sm leading-6 text-muted-foreground">Review the full job description and confirm your eligibility before applying.</p>}
                  </div>
                </CardContent>
                <CardFooter className="flex flex-wrap items-center justify-between gap-3 p-5 sm:px-6">
                  {detailError?.id === job.id && <p role="alert" className="text-sm text-destructive">{detailError.message}</p>}
                  <Button type="button" className="ml-auto" disabled={openingJob !== null} onClick={() => void viewJob(job.id)}>
                    {openingJob === job.id ? <Spinner className="text-current" label="Opening job details" /> : null}
                    {openingJob === job.id ? "Opening…" : "View job details"}
                    {openingJob !== job.id && <ArrowRight aria-hidden="true" />}
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
          {error ? (
            <Card className="flex flex-wrap items-center justify-between gap-3 p-5" role="alert">
              <p className="text-sm text-destructive">{error}</p>
              <Button type="button" variant="outline" onClick={retry}>Try again</Button>
            </Card>
          ) : hasMore ? (
            <div className="flex justify-center py-2">
              <Button type="button" variant="outline" onClick={loadMore} disabled={loading}>
                {loading && <Spinner className="text-current" label="Loading more recommendations" />}
                {loading ? "Loading…" : "Load more recommendations"}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
