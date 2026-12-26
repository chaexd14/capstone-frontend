import * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";

function PageHeaderSkeleton({ withAction = true }: { withAction?: boolean }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6">
      <div className="space-y-2.5">
        <Skeleton className="h-8 w-56 rounded-lg" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      {withAction ? <Skeleton className="h-10 w-36 rounded-xl" /> : null}
    </div>
  );
}

function ToolbarSkeleton({ withTabs = false }: { withTabs?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {withTabs ? (
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24 rounded-xl" />
          <Skeleton className="h-9 w-24 rounded-xl" />
          <Skeleton className="h-9 w-24 rounded-xl" />
        </div>
      ) : null}
      <div className="flex flex-1 flex-wrap items-center justify-end gap-2.5">
        <Skeleton className="h-10 w-64 max-w-full rounded-xl" />
        <Skeleton className="h-10 w-36 rounded-xl" />
        <Skeleton className="h-10 w-24 rounded-xl" />
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading recruiter dashboard"
      className="space-y-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2.5">
          <Skeleton className="h-8 w-52 rounded-lg" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-10 w-36 rounded-xl" />
      </div>

      <div className="grid grid-cols-2 gap-x-5 gap-y-6 border-y border-border py-5 sm:grid-cols-4 sm:gap-x-8">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-8 w-16 rounded-lg" />
            <Skeleton className="h-4 w-36 max-w-full" />
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <div className="space-y-4 rounded-2xl border border-border bg-card p-6">
          <div className="space-y-2">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </div>
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="space-y-2">
              <div className="flex justify-between gap-4">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-16" />
              </div>
              <Skeleton className="h-2 w-full rounded-full" />
            </div>
          ))}
        </div>

        <div className="space-y-4 rounded-2xl border border-border bg-card p-6">
          <div className="space-y-2">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-4 w-60 max-w-full" />
          </div>
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="space-y-2">
              <div className="flex justify-between gap-4">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-4 w-16" />
              </div>
              <Skeleton className="h-2 w-full rounded-full" />
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        {Array.from({ length: 2 }).map((_, panel) => (
          <div
            key={panel}
            className="overflow-hidden rounded-2xl border border-border bg-card"
          >
            <div className="flex items-center justify-between gap-3 border-b border-border/70 px-6 py-5">
              <div className="space-y-2">
                <Skeleton className="h-5 w-36" />
                <Skeleton className="h-4 w-56 max-w-full" />
              </div>
              <Skeleton className="h-8 w-20 rounded-lg" />
            </div>
            <div className="divide-y divide-border/70">
              {Array.from({ length: 4 }).map((_, row) => (
                <div key={row} className="flex items-center gap-3 px-6 py-4">
                  <Skeleton className="size-10 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-48 max-w-full" />
                    <Skeleton className="h-4 w-36 max-w-full" />
                  </div>
                  <Skeleton className="h-4 w-20 shrink-0" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TableRowsSkeleton({
  rows = 6,
  label = "Loading records",
}: {
  rows?: number;
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-label={label}
      className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
    >
      <div className="flex items-center gap-4 border-b border-border bg-muted/40 px-5 py-3.5">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-4 w-40" />
        <Skeleton className="hidden h-4 w-28 sm:block" />
        <Skeleton className="ml-auto h-4 w-20" />
      </div>
      <div className="divide-y divide-border/70">
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className="flex items-center gap-4 px-5 py-4"
          >
            <Skeleton className="size-9 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-52 max-w-[75%]" />
              <Skeleton className="h-4 w-36 max-w-[55%]" />
            </div>
            <Skeleton className="hidden h-4 w-28 md:block" />
            <Skeleton className="hidden h-4 w-16 sm:block" />
            <Skeleton className="h-6 w-20 shrink-0 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TableCollectionSkeleton({
  label = "Loading workspace view",
  withTabs = false,
}: {
  label?: string;
  withTabs?: boolean;
}) {
  return (
    <div role="status" aria-label={label} className="space-y-6">
      <PageHeaderSkeleton />
      <ToolbarSkeleton withTabs={withTabs} />
      <TableRowsSkeleton rows={6} label={label} />
    </div>
  );
}

export function PipelineBoardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading recruitment pipeline"
      className="overflow-x-auto pb-3"
    >
      <div className="grid min-w-[1260px] grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, col) => (
          <div
            key={col}
            className="min-h-[440px] space-y-3 rounded-2xl border border-border/60 bg-muted/50 p-3"
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-6 w-8 rounded-full" />
            </div>
            <Skeleton className="mx-1 h-4 w-36" />
            <div className="space-y-2.5 pt-2">
              {Array.from({ length: col < 3 ? 3 : 2 }).map((_, card) => (
                <div
                  key={card}
                  className="space-y-3 rounded-xl border border-border bg-card p-3.5"
                >
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="h-4 w-40 max-w-full" />
                  </div>
                  <div className="flex gap-2">
                    <Skeleton className="h-6 w-20 rounded-full" />
                    <Skeleton className="h-6 w-14 rounded-full" />
                  </div>
                  <Skeleton className="h-8 w-full rounded-lg" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PipelineSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading recruitment pipeline"
      className="space-y-6"
    >
      <PageHeaderSkeleton withAction={false} />
      <ToolbarSkeleton />
      <PipelineBoardSkeleton />
    </div>
  );
}

export function TasksListSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading recruiter tasks"
      className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
    >
      {Array.from({ length: 5 }).map((_, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-4 px-5 py-4"
        >
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <Skeleton className="mt-0.5 size-6 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <Skeleton className="h-4 w-56 max-w-full" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
          </div>
          <Skeleton className="h-8 w-28 shrink-0 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

export function TasksSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading follow-up tasks"
      className="space-y-6"
    >
      <PageHeaderSkeleton />
      <div className="grid grid-cols-3 gap-x-6 gap-y-4 border-b border-border pb-6">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-8 w-14 rounded-lg" />
            <Skeleton className="h-4 w-32 max-w-full" />
          </div>
        ))}
      </div>
      <ToolbarSkeleton withTabs />
      <TasksListSkeleton />
    </div>
  );
}

export function TemplatesGridSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading message templates"
      className="grid grid-cols-1 gap-4 xl:grid-cols-2"
    >
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-xs"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-6 w-24 rounded-full" />
              <div className="flex gap-1.5">
                <Skeleton className="size-8 rounded-lg" />
                <Skeleton className="size-8 rounded-lg" />
              </div>
            </div>
            <Skeleton className="h-5 w-52 max-w-full" />
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-8 w-24 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TemplatesSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading message templates"
      className="space-y-6"
    >
      <PageHeaderSkeleton />
      <ToolbarSkeleton withTabs />
      <TemplatesGridSkeleton />
    </div>
  );
}

export function JobDetailSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading job requisition"
      className="space-y-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-2.5">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-8 w-72 max-w-full rounded-lg" />
          <Skeleton className="h-4 w-56 max-w-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-10 w-28 rounded-xl" />
          <Skeleton className="h-10 w-10 rounded-xl" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-5 border-b border-border pb-6 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-8 w-16 rounded-lg" />
            <Skeleton className="h-4 w-32 max-w-full" />
          </div>
        ))}
      </div>

      <ToolbarSkeleton withTabs />
      <TableRowsSkeleton rows={5} label="Loading applicants" />
    </div>
  );
}

export function SystemMonitoringSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading system monitoring"
      className="space-y-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2.5">
          <Skeleton className="h-8 w-52 rounded-lg" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-7 w-24 rounded-full" />
          <Skeleton className="h-10 w-28 rounded-xl" />
        </div>
      </div>

      <div className="grid gap-6 rounded-2xl border border-border bg-card p-6 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-8 w-24 rounded-lg" />
            <Skeleton className="h-4 w-36 max-w-full" />
          </div>
        ))}
      </div>

      <div className="space-y-4 rounded-2xl border border-border bg-card p-6">
        <div className="space-y-2">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <div className="divide-y divide-border">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="flex flex-wrap items-center justify-between gap-3 py-3.5"
            >
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-6 w-24 rounded-full" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-7 xl:grid-cols-[minmax(0,1.25fr)_minmax(20rem,0.75fr)]">
        <div className="space-y-4 rounded-2xl border border-border bg-card p-6">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-44 w-full rounded-xl" />
          <div className="grid gap-4 sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="space-y-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-2 w-full rounded-full" />
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-3 rounded-2xl border border-border bg-card p-6">
          <Skeleton className="h-5 w-40" />
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="flex justify-between py-2.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PlatformManagementSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading companies and staff"
      className="space-y-6"
    >
      <PageHeaderSkeleton />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(13rem,17rem)_minmax(0,1fr)]">
        <div className="space-y-2 rounded-xl border border-border bg-card p-3">
          <Skeleton className="mx-2 mb-3 h-5 w-32" />
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="h-10 w-full rounded-lg" />
          ))}
        </div>
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-72 max-w-full" />
              <div className="flex gap-2 pt-1">
                <Skeleton className="h-6 w-24 rounded-full" />
                <Skeleton className="h-6 w-24 rounded-full" />
                <Skeleton className="h-6 w-28 rounded-full" />
              </div>
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-9 w-28 rounded-lg" />
              <Skeleton className="h-9 w-36 rounded-lg" />
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="border-b border-border bg-muted/50 px-4 py-3">
              <Skeleton className="h-4 w-36" />
            </div>
            <div className="divide-y divide-border">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-4 w-56 max-w-full" />
                  </div>
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-6 w-16 rounded-full" />
                    <Skeleton className="h-8 w-20 rounded-lg" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
