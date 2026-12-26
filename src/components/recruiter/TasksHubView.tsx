"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, Circle, Clock3, RefreshCw } from "lucide-react";
import { useRecruiter } from "@/context/RecruiterContext";
import { fetchApi, type PaginatedTasksResponse } from "@/lib/api";
import { invalidatePaginatedCache, usePaginatedApi } from "@/hooks/use-paginated-api";
import { cn } from "@/lib/utils";
import { Application, GlobalRecruiterTask } from "@/types/application";
import { TasksListSkeleton } from "./AdminSkeletons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { FilterTabs } from "@/components/ui/filter-tabs";
import { IconButton } from "@/components/ui/icon-button";
import { MetricSummary } from "@/components/ui/metric-summary";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { toast } from "@/components/ui/sonner";
import { StatusBadge } from "@/components/ui/status-badge";
import { CollectionToolbar } from "@/components/ui/toolbar";
import { ServerPagination } from "@/components/ui/server-pagination";

interface TasksHubViewProps {
  onSelectApplication: (app: Application) => void;
}

type TaskStatusFilter = "open" | "overdue" | "completed" | "all";

function classifyTaskDue(dueAt?: string | null): { isOverdue: boolean; isDueToday: boolean } {
  if (!dueAt) return { isOverdue: false, isDueToday: false };
  const nowDate = new Date();
  const nowMs = nowDate.getTime();
  const dueMs = new Date(dueAt).getTime();
  const todayEnd = new Date(nowDate);
  todayEnd.setHours(23, 59, 59, 999);
  return {
    isOverdue: dueMs < nowMs,
    isDueToday: dueMs >= nowMs && dueMs <= todayEnd.getTime(),
  };
}

function formatDue(value?: string | null) {
  if (!value) return "No due date";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function TasksHubView({ onSelectApplication }: TasksHubViewProps) {
  const { applications, jobs, anonymize, adjustTaskCounts, mergeApplicationPatch } = useRecruiter();
  const [statusTab, setStatusTab] = useState<TaskStatusFilter>("open");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [jobFilter, setJobFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const tasksEndpoint = useMemo(() => {
    const params = new URLSearchParams({
      status: statusTab,
      assigned_to: assigneeFilter,
    });
    if (priorityFilter !== "ALL") params.set("priority", priorityFilter);
    if (jobFilter !== "all") params.set("job_id", jobFilter);
    if (debouncedQuery) params.set("q", debouncedQuery);
    params.set("page", String(page));
    params.set("page_size", "20");
    return `/applications/tasks/?${params.toString()}`;
  }, [assigneeFilter, debouncedQuery, jobFilter, page, priorityFilter, statusTab]);

  const {
    data: pageData,
    loading,
    isFetching,
    error,
    refresh: refreshTasks,
    setData: setPageData,
  } = usePaginatedApi<GlobalRecruiterTask, PaginatedTasksResponse<GlobalRecruiterTask>>(
    tasksEndpoint
  );

  const tasks = useMemo(() => pageData?.results ?? [], [pageData]);
  const summary = pageData?.summary ?? { open: 0, overdue: 0, due_today: 0 };

  const toggleTask = async (task: GlobalRecruiterTask) => {
    const nextComplete = !task.is_complete;
    const prevPageData = pageData;
    const { isOverdue, isDueToday } = classifyTaskDue(task.due_at);

    const openDelta = nextComplete ? -1 : 1;
    const overdueDelta = isOverdue ? openDelta : 0;
    const dueTodayDelta = isDueToday ? openDelta : 0;

    // Optimistic update for task row, summary counters, and sidebar badge
    setPageData((prev) => {
      if (!prev) return prev;
      const updatedList = prev.results.map((item) =>
        item.id === task.id
          ? {
              ...item,
              is_complete: nextComplete,
              completed_at: nextComplete ? new Date().toISOString() : null,
            }
          : item
      );
      const nextResults =
        statusTab === "open" || statusTab === "overdue"
          ? updatedList.filter((item) => !item.is_complete)
          : statusTab === "completed"
            ? updatedList.filter((item) => item.is_complete)
            : updatedList;
      return {
        ...prev,
        results: nextResults,
        summary: {
          open: Math.max(0, (prev.summary?.open ?? 0) + openDelta),
          overdue: Math.max(0, (prev.summary?.overdue ?? 0) + overdueDelta),
          due_today: Math.max(0, (prev.summary?.due_today ?? 0) + dueTodayDelta),
        },
      };
    });
    adjustTaskCounts(openDelta, overdueDelta);
    const linkedApp = applications.find((a) => a.id === task.application);
    if (linkedApp) {
      mergeApplicationPatch(linkedApp.id, {
        open_task_count: Math.max(0, (linkedApp.open_task_count || 0) + openDelta),
      });
    }
    toast.success(nextComplete ? "Task completed" : "Task reopened");

    try {
      await fetchApi<GlobalRecruiterTask>(
        `/applications/${task.application}/tasks/${task.id}/`,
        { method: "PATCH", body: JSON.stringify({ is_complete: nextComplete }) }
      );
      invalidatePaginatedCache("/applications/tasks/");
    } catch (err) {
      setPageData(prevPageData);
      adjustTaskCounts(-openDelta, -overdueDelta);
      if (linkedApp) {
        mergeApplicationPatch(linkedApp.id, {
          open_task_count: linkedApp.open_task_count || 0,
        });
      }
      toast.error("Task not updated", {
        description: err instanceof Error ? err.message : "Try again.",
      });
    }
  };

  const filteredTasks = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return tasks;
    return tasks.filter((task) =>
      [
        task.title,
        task.candidate_code,
        task.job_title,
        task.assigned_to_name,
        ...(anonymize ? [] : [task.applicant_name]),
      ].some((val) => val?.toLowerCase().includes(needle))
    );
  }, [anonymize, query, tasks]);

  const hasFilters = Boolean(query.trim() || priorityFilter !== "ALL" || assigneeFilter !== "all" || jobFilter !== "all");
  const clearFilters = () => {
    setQuery("");
    setPriorityFilter("ALL");
    setAssigneeFilter("all");
    setJobFilter("all");
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader className="border-b border-border pb-6">
        <div>
          <PageHeaderTitle>Follow-up tasks</PageHeaderTitle>
          <PageHeaderDescription>
            Track every candidate follow-up across active requisitions so strong applicants never slip through the cracks.
          </PageHeaderDescription>
        </div>
        <PageHeaderActions>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setNowMs(Date.now());
              void refreshTasks(true);
            }}
            disabled={isFetching}
          >
            <RefreshCw className={isFetching ? "animate-spin" : ""} aria-hidden="true" />
            Refresh
          </Button>
        </PageHeaderActions>
      </PageHeader>

      <section aria-label="Task summary" className="grid grid-cols-3 gap-x-6 gap-y-4 border-b border-border pb-6">
        <MetricSummary label="Open tasks" value={summary.open} description="Active follow-ups" tone="brand" />
        <MetricSummary label="Overdue" value={summary.overdue} description="Past due date" />
        <MetricSummary label="Due today" value={summary.due_today} description="Needs action today" tone="success" />
      </section>

      <CollectionToolbar
        label="Task inbox controls"
        tabs={
          <FilterTabs
            label="Task status"
            value={statusTab}
            onValueChange={(value) => { setStatusTab(value as TaskStatusFilter); setPage(1); }}
            tabs={[
              { id: "open", label: "Open", count: summary.open },
              { id: "overdue", label: "Overdue", count: summary.overdue },
              { id: "completed", label: "Completed" },
              { id: "all", label: "All" },
            ]}
          />
        }
        search={
          <SearchInput
            aria-label="Search tasks"
            placeholder="Search task, candidate code, or job…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onClear={() => setQuery("")}
            containerClassName="w-full sm:w-64"
          />
        }
        filterFields={[
          {
            id: "assignee",
            label: "Task owner",
            value: assigneeFilter,
            defaultValue: "all",
            options: [
              { value: "all", label: "All owners" },
              { value: "me", label: "Assigned to me" },
            ],
          },
          {
            id: "priority",
            label: "Priority",
            value: priorityFilter,
            defaultValue: "ALL",
            options: [
              { value: "ALL", label: "All priorities" },
              { value: "HIGH", label: "High priority" },
              { value: "MEDIUM", label: "Medium" },
              { value: "LOW", label: "Low" },
            ],
          },
          {
            id: "job",
            label: "Job requisition",
            value: jobFilter,
            defaultValue: "all",
            triggerClassName: "w-48",
            options: [
              { value: "all", label: "All requisitions" },
              ...jobs.map((job) => ({ value: String(job.id), label: job.title })),
            ],
          },
        ]}
        onFilterValuesChange={(values) => {
          setAssigneeFilter(values.assignee);
          setPriorityFilter(values.priority);
          setJobFilter(values.job);
          setPage(1);
        }}
        hasActiveFilters={hasFilters}
        onClearFilters={clearFilters}
      />

      {loading && !pageData ? (
        <TasksListSkeleton />
      ) : error && !pageData ? (
        <ErrorState title="Could not load tasks" description={error} onAction={() => void refreshTasks(true)} />
      ) : filteredTasks.length === 0 ? (
        <EmptyState
          title={hasFilters ? "No tasks match these filters" : "No tasks in this queue"}
          description={
            hasFilters
              ? "Clear filters to view your full follow-up backlog."
              : "Tasks created inside any candidate review modal or pipeline card will appear here."
          }
          actionLabel={hasFilters ? "Clear filters" : undefined}
          onAction={hasFilters ? clearFilters : undefined}
          className="rounded-2xl border border-dashed border-border bg-muted/30"
        />
      ) : (
        <section
          aria-label="Task list"
          className={cn(
            "divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-xs transition-opacity duration-150",
            isFetching && "opacity-60"
          )}
        >
          {filteredTasks.map((task) => {
            const isOverdue = !task.is_complete && Boolean(task.due_at && new Date(task.due_at).getTime() < nowMs);
            const linkedApp = applications.find((a) => a.id === task.application);
            const candidateLabel = anonymize
              ? task.candidate_code
              : `${task.applicant_name} (${task.candidate_code})`;

            return (
              <div
                key={task.id}
                className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <IconButton
                    label={task.is_complete ? `Reopen ${task.title}` : `Complete ${task.title}`}
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => void toggleTask(task)}
                    className="mt-0.5 shrink-0"
                  >
                    {task.is_complete ? (
                      <CheckCircle2 className="size-5 text-success" />
                    ) : (
                      <Circle className="size-5 text-muted-foreground" />
                    )}
                  </IconButton>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-sm font-semibold ${task.is_complete ? "text-muted-foreground line-through" : "text-foreground"
                          }`}
                      >
                        {task.title}
                      </span>
                      <StatusBadge
                        status={
                          task.priority === "HIGH" ? "danger" : task.priority === "MEDIUM" ? "warning" : "neutral"
                        }
                      >
                        {task.priority.toLowerCase()}
                      </StatusBadge>
                      {isOverdue ? <StatusBadge status="danger" dot>Overdue</StatusBadge> : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">{candidateLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{task.job_title}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock3 className="size-3.5" aria-hidden="true" />
                        {formatDue(task.due_at)}
                      </span>
                      {task.assigned_to_name ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <Badge variant="outline">{task.assigned_to_name}</Badge>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>

                {linkedApp ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onSelectApplication(linkedApp)}
                    className="shrink-0 self-start sm:self-center"
                  >
                    <span>Open candidate</span>
                    <ArrowRight aria-hidden="true" />
                  </Button>
                ) : null}
              </div>
            );
          })}
        </section>
      )}
      {pageData ? (
        <ServerPagination
          page={pageData.page}
          pageSize={pageData.page_size}
          count={pageData.count}
          totalPages={pageData.total_pages}
          loading={isFetching}
          onPageChange={setPage}
        />
      ) : null}
    </div>
  );
}
