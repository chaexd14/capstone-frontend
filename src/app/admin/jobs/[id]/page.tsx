"use client";

import { Button } from "@/components/ui/button";
import React, { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useRecruiter } from "@/context/RecruiterContext";
import { JobProfileView } from "@/components/recruiter/JobProfileView";
import { JobDetailSkeleton } from "@/components/recruiter/AdminSkeletons";
import { fetchApi } from "@/lib/api";
import { Job } from "@/types/job";
import { Application } from "@/types/application";
import { usePaginatedApi } from "@/hooks/use-paginated-api";
import { ServerPagination } from "@/components/ui/server-pagination";
import { ErrorState } from "@/components/ui/feedback";

export default function JobDetailPage() {
  const params = useParams();
  const router = useRouter();
  const jobId = params?.id as string;

  const {
    jobs,
    anonymize,
    onJobUpdated,
    onJobArchived,
    onApplicationUpdated,
  } = useRecruiter();
  const [fetchedJob, setFetchedJob] = useState<Job | null>(null);
  const [loadedJobId, setLoadedJobId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const {
    data: applicationsPage,
    loading: applicationsLoading,
    isFetching: applicationsFetching,
    error: applicationsError,
    refresh: refreshApplications,
  } = usePaginatedApi<Application>(
    jobId ? `/jobs/${jobId}/applicants/?page=${page}&page_size=20` : null
  );

  const currentJob = useMemo(() => {
    const matchedFetched = fetchedJob && String(fetchedJob.id) === String(jobId) ? fetchedJob : null;
    return matchedFetched || jobs.find((j) => String(j.id) === String(jobId));
  }, [fetchedJob, jobs, jobId]);

  const detailLoading = Boolean(jobId) && loadedJobId !== jobId;

  useEffect(() => {
    if (!jobId) return;
    let active = true;
    void fetchApi<Job>(`/jobs/${jobId}/`)
      .then((job) => {
        if (active) setFetchedJob(job);
      })
      .catch(() => null)
      .finally(() => {
        if (active) setLoadedJobId(jobId);
      });
    return () => {
      active = false;
    };
  }, [jobId]);

  if (detailLoading && !currentJob) {
    return <JobDetailSkeleton />;
  }

  if (!currentJob) {
    return (
      <div className="my-8 space-y-3 rounded-2xl border border-dashed border-border bg-card p-12 text-center">
        <h2 className="text-base font-bold text-foreground">Job not found</h2>
        <p className="mx-auto max-w-sm text-sm text-muted-foreground">
          Job #{jobId} may have been removed or could not be loaded. Return to the job list and try again.
        </p>
        <Button
          onClick={() => router.push("/admin?view=jobs")}
          variant="outline"
          size="sm"
          className="text-sm font-semibold"
        >
          &larr; Back to jobs
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <JobProfileView
        job={currentJob}
        applications={applicationsPage?.results ?? []}
        applicationsLoading={applicationsLoading && !applicationsPage}
        applicationsFetching={applicationsFetching}
        anonymize={anonymize}
        onBack={() => router.push("/admin?view=jobs")}
        onApplicationUpdated={onApplicationUpdated}
        onJobUpdated={onJobUpdated}
        onJobArchived={(id) => {
          onJobArchived(id);
          router.push("/admin?view=jobs");
        }}
      />
      {applicationsError ? (
        <ErrorState
          title="Could not load applicants"
          description={applicationsError}
          onAction={() => void refreshApplications()}
          className="rounded-2xl border border-border bg-card"
        />
      ) : null}
      {applicationsPage ? (
        <ServerPagination
          page={applicationsPage.page}
          pageSize={applicationsPage.page_size}
          count={applicationsPage.count}
          totalPages={applicationsPage.total_pages}
          loading={applicationsFetching}
          onPageChange={setPage}
        />
      ) : null}
    </div>
  );
}
