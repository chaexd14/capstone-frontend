"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useRouter } from "next/navigation";
import { Job } from "@/types/job";
import {
  Application,
  ApplicationStatus,
  RejectionReason,
  TeamMember,
} from "@/types/application";
import {
  ApiError,
  clearResumeBlobCache,
  fetchApi,
  type PaginatedResponse,
  type PaginatedTasksResponse,
} from "@/lib/api";
import {
  DEFAULT_APPLICATIONS_ENDPOINT,
  DEFAULT_JOBS_ENDPOINT,
  DEFAULT_TASKS_ENDPOINT,
  fetchRecruiterAnalyticsCached,
  invalidateRecruiterAnalytics,
  peekRecruiterAnalytics,
} from "@/lib/admin-cache";
import {
  invalidatePaginatedCache,
  seedPaginatedCache,
} from "@/hooks/use-paginated-api";
import { createClient } from "@/lib/supabase/client";
import { removeChannelSafely, subscribeToChannelSafely } from "@/lib/supabase/realtime";
import {
  buildRecruiterUserInfo,
  type AuthMeResponse,
  type RecruiterUserInfo,
} from "@/lib/user-identity";
import type { AccountIdentity } from "@/types/account";
import type { GlobalRecruiterTask, RecruiterAnalytics } from "@/types/application";

export type { RecruiterUserInfo };

export interface CompactApplicationPatch {
  id: number;
  status?: ApplicationStatus;
  rejection_reason?: RejectionReason | "";
  rejection_note?: string;
  tags?: string[];
  updated_at?: string;
  latest_activity_at?: string | null;
}

export interface StatusUpdateOptions {
  reason?: RejectionReason | "";
  note?: string;
}

export type JobLifecycleAction = "close" | "reopen" | "archive" | "delete-draft";

interface RecruiterContextValue {
  currentUser: RecruiterUserInfo | null;
  authChecked: boolean;
  anonymize: boolean;
  setAnonymize: (val: boolean) => void;
  jobs: Job[];
  applications: Application[];
  analytics: RecruiterAnalytics | null;
  refreshAnalytics: () => Promise<void>;
  workspaceTotals: {
    activeJobs: number;
    applications: number;
    pipeline: number;
  };
  teamMembers: TeamMember[];
  openTasksCount: number;
  overdueTasksCount: number;
  pendingApplicationIds: Set<number>;
  backendOnline: boolean;
  loading: boolean;
  loadData: () => Promise<void>;
  ensureTeamMembers: () => Promise<void>;
  onJobCreated: (newJob: Job) => void;
  onJobUpdated: (updatedJob: Job) => void;
  onJobArchived: (jobId: number) => void;
  onApplicationUpdated: (updatedApp: Application) => void;
  mergeApplicationPatch: (appId: number, patch: Partial<Application>) => void;
  updateApplicationStatus: (
    app: Application,
    newStatus: ApplicationStatus,
    options?: StatusUpdateOptions
  ) => Promise<Application>;
  bulkUpdateApplicationStatus: (
    applicationIds: number[],
    newStatus: ApplicationStatus,
    options?: StatusUpdateOptions
  ) => Promise<number>;
  updateJobStatusOptimistic: (
    job: Job,
    action: JobLifecycleAction
  ) => Promise<Job | null>;
  adjustTaskCounts: (openDelta: number, overdueDelta?: number) => void;
  handleLogout: () => Promise<void>;
  updateCurrentUserIdentity: (identity: AccountIdentity) => void;
  isCreateJobOpen: boolean;
  setIsCreateJobOpen: (open: boolean) => void;
}

const RecruiterContext = createContext<RecruiterContextValue | undefined>(undefined);

export function RecruiterProvider({
  children,
  initialUser = null,
}: {
  children: React.ReactNode;
  initialUser?: RecruiterUserInfo | null;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [currentUser, setCurrentUser] = useState<RecruiterUserInfo | null>(initialUser);
  const [authChecked, setAuthChecked] = useState<boolean>(Boolean(initialUser));
  const [anonymize, setAnonymize] = useState<boolean>(true);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [analytics, setAnalytics] = useState<RecruiterAnalytics | null>(() =>
    peekRecruiterAnalytics()
  );
  const [workspaceTotals, setWorkspaceTotals] = useState({
    activeJobs: 0,
    applications: 0,
    pipeline: 0,
  });
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [openTasksCount, setOpenTasksCount] = useState(0);
  const [overdueTasksCount, setOverdueTasksCount] = useState(0);
  const [backendOnline, setBackendOnline] = useState<boolean>(Boolean(initialUser));
  const [loading, setLoading] = useState<boolean>(
    () => initialUser?.role !== "superadmin"
  );
  const [isCreateJobOpen, setIsCreateJobOpen] = useState(false);
  const [pendingApplicationIds, setPendingApplicationIds] = useState<Set<number>>(new Set());

  const applicationsRef = useRef<Application[]>([]);
  const jobsRef = useRef<Job[]>([]);
  const mutationEpochRef = useRef(0);
  const loadSeqRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);
  const lastLoadCompletedAtRef = useRef(0);
  const teamLoadedForUserRef = useRef<string | null>(null);
  const applicationMutationChainsRef = useRef<Map<number, Promise<unknown>>>(new Map());
  const applicationRealtimeConnectedRef = useRef(false);

  useEffect(() => {
    applicationsRef.current = applications;
  }, [applications]);

  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);

  const clearRecruiterStorage = useCallback(() => {
    try {
      clearResumeBlobCache();
      sessionStorage.removeItem("tm_cached_apps");
      sessionStorage.removeItem("tm_cached_jobs");
      localStorage.removeItem("talentmatch_recruiter_user");
      localStorage.removeItem("talentmatch_recruiter_token");
    } catch {}
  }, []);

  // React to client sign-out events and run fallback client verification only when
  // server-side auth bootstrap was unavailable.
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        loadAbortRef.current?.abort();
        clearRecruiterStorage();
        setCurrentUser(null);
        setJobs([]);
        setApplications([]);
        setAnalytics(null);
        router.replace("/recruiter/login");
      }
    });

    if (initialUser) {
      return () => {
        subscription.unsubscribe();
      };
    }

    const checkAuth = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session?.user || !session.access_token) {
          clearRecruiterStorage();
          router.replace("/recruiter/login?next=/admin");
          return;
        }

        // Authoritatively verify JWT + role with Django backend
        const meData = await fetchApi<AuthMeResponse>("/auth/me/");
        const verifiedRole = meData?.user?.role?.toLowerCase();

        // Fail-closed authorization boundary: only authorized recruiters or superadmins allowed
        if (verifiedRole !== "recruiter" && verifiedRole !== "superadmin") {
          clearRecruiterStorage();
          router.replace("/careers?error=recruiter_only");
          return;
        }

        clearRecruiterStorage();
        setCurrentUser(buildRecruiterUserInfo(session.user, meData.user, verifiedRole));
      } catch (err) {
        console.error("Auth check failed:", err);
        clearRecruiterStorage();
        if (err instanceof ApiError && err.status === 401) {
          await supabase.auth.signOut({ scope: "local" });
        }
        router.replace("/recruiter/login");
      } finally {
        setAuthChecked(true);
      }
    };
    void checkAuth();

    return () => {
      subscription.unsubscribe();
    };
  }, [initialUser, router, supabase, clearRecruiterStorage]);

  const isPlatformAdmin = currentUser?.role === "superadmin";
  const currentUserId = currentUser?.id ?? null;

  const refreshAnalytics = useCallback(async () => {
    if (isPlatformAdmin) return;
    try {
      const data = await fetchRecruiterAnalyticsCached(true);
      setAnalytics(data);
    } catch {
      // Non-blocking enrichment
    }
  }, [isPlatformAdmin]);

  const loadData = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    const startEpoch = mutationEpochRef.current;
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;

    try {
      if (isPlatformAdmin) {
        // Super admin access was already verified via `/auth/me/`; avoid redundant re-fetch
        setBackendOnline(true);
        setLoading(false);
        lastLoadCompletedAtRef.current = Date.now();
        return;
      }

      const [jobsData, appsData, tasksData, analyticsData] = await Promise.all([
        fetchApi<PaginatedResponse<Job>>(DEFAULT_JOBS_ENDPOINT, {
          signal: controller.signal,
        }),
        fetchApi<PaginatedResponse<Application>>(DEFAULT_APPLICATIONS_ENDPOINT, {
          signal: controller.signal,
        }),
        fetchApi<PaginatedTasksResponse<GlobalRecruiterTask>>(DEFAULT_TASKS_ENDPOINT, {
          signal: controller.signal,
        }).catch(() => null),
        fetchRecruiterAnalyticsCached(false).catch(() => null),
      ]);

      // Discard stale poll responses if a newer load started or a local optimistic mutation occurred mid-flight
      if (
        controller.signal.aborted ||
        seq !== loadSeqRef.current ||
        startEpoch !== mutationEpochRef.current
      ) {
        return;
      }

      // Seed the shared paginated SWR cache so switching to Jobs, Applicants, or Tasks is instant
      seedPaginatedCache(DEFAULT_JOBS_ENDPOINT, jobsData);
      seedPaginatedCache(DEFAULT_APPLICATIONS_ENDPOINT, appsData);
      if (tasksData) {
        seedPaginatedCache(DEFAULT_TASKS_ENDPOINT, tasksData);
      }
      if (analyticsData) {
        setAnalytics(analyticsData);
      }

      setJobs(jobsData.results);
      setApplications(appsData.results);
      const jobStatuses = jobsData.facets?.status_counts ?? {};
      const applicationStatuses = appsData.facets?.status_counts ?? {};
      setWorkspaceTotals({
        activeJobs: Number(jobStatuses.PUBLISHED ?? 0),
        applications: appsData.count,
        pipeline: Object.entries(applicationStatuses).reduce(
          (total, [status, count]) =>
            status === "HIRED" || status === "REJECTED" ? total : total + Number(count),
          0
        ),
      });
      if (tasksData?.summary) {
        setOpenTasksCount(tasksData.summary.open);
        setOverdueTasksCount(tasksData.summary.overdue);
      } else {
        setOpenTasksCount(
          appsData.results.reduce((sum, app) => sum + (app.open_task_count || 0), 0)
        );
      }
      setBackendOnline(true);
      setLoading(false);
      lastLoadCompletedAtRef.current = Date.now();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (controller.signal.aborted || seq !== loadSeqRef.current) {
        return;
      }
      if (err instanceof ApiError && err.status === 401) {
        setJobs([]);
        setApplications([]);
        setAnalytics(null);
        setCurrentUser(null);
        teamLoadedForUserRef.current = null;
        clearRecruiterStorage();
        await supabase.auth.signOut({ scope: "local" });
        router.replace("/recruiter/login");
      }
      console.error("Data load error:", err);
      setBackendOnline(false);
      setLoading(false);
    }
  }, [clearRecruiterStorage, isPlatformAdmin, router, supabase]);

  const ensureTeamMembers = useCallback(async () => {
    if (!currentUserId || teamLoadedForUserRef.current === currentUserId) return;
    teamLoadedForUserRef.current = currentUserId;
    try {
      const team = await fetchApi<TeamMember[]>("/companies/team/");
      setTeamMembers(team);
    } catch (error) {
      teamLoadedForUserRef.current = null;
      throw error;
    }
  }, [currentUserId]);

  useEffect(() => {
    if (!currentUser || isPlatformAdmin) return;
    let active = true;
    queueMicrotask(() => {
      if (active) void loadData();
    });

    return () => {
      active = false;
      loadAbortRef.current?.abort();
    };
  }, [currentUser, isPlatformAdmin, loadData]);

  const handleLogout = useCallback(async () => {
    loadAbortRef.current?.abort();
    teamLoadedForUserRef.current = null;
    clearRecruiterStorage();
    try {
      await supabase.auth.signOut();
    } catch {}
    try {
      await fetchApi("/auth/logout/", { method: "POST" });
    } catch {}
    try {
      localStorage.removeItem("talentmatch_recruiter_user");
      localStorage.removeItem("talentmatch_recruiter_token");
      localStorage.removeItem("talentmatch_token");
      localStorage.removeItem("talentmatch_user");
      sessionStorage.removeItem("tm_cached_apps");
      sessionStorage.removeItem("tm_cached_jobs");
    } catch {}
    setCurrentUser(null);
    router.replace("/recruiter/login");
    router.refresh();
  }, [clearRecruiterStorage, router, supabase]);

  const updateCurrentUserIdentity = useCallback((identity: AccountIdentity) => {
    setCurrentUser((current) =>
      current
        ? {
            ...current,
            firstName: identity.first_name,
            lastName: identity.last_name,
            name: identity.name || [identity.first_name, identity.last_name].filter(Boolean).join(" "),
          }
        : current
    );
  }, []);

  const onJobCreated = useCallback((newJob: Job) => {
    mutationEpochRef.current += 1;
    invalidatePaginatedCache("/jobs/");
    invalidateRecruiterAnalytics();
    setJobs((prev) => [newJob, ...prev]);
    if (newJob.status === "PUBLISHED") {
      setWorkspaceTotals((prev) => ({ ...prev, activeJobs: prev.activeJobs + 1 }));
    }
  }, []);

  const onJobUpdated = useCallback((updatedJob: Job) => {
    mutationEpochRef.current += 1;
    invalidatePaginatedCache("/jobs/");
    invalidateRecruiterAnalytics();
    setJobs((prev) => {
      const exists = prev.some((j) => j.id === updatedJob.id);
      return exists ? prev.map((j) => (j.id === updatedJob.id ? updatedJob : j)) : [updatedJob, ...prev];
    });
  }, []);

  const onJobArchived = useCallback((jobId: number) => {
    mutationEpochRef.current += 1;
    invalidatePaginatedCache("/jobs/");
    invalidatePaginatedCache("/archived-jobs/");
    invalidatePaginatedCache("/applications/");
    invalidateRecruiterAnalytics();
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
    setApplications((prev) => prev.filter((a) => a.job !== jobId));
  }, []);

  const onApplicationUpdated = useCallback((updatedApp: Application) => {
    mutationEpochRef.current += 1;
    invalidatePaginatedCache("/applications/");
    invalidateRecruiterAnalytics();
    setApplications((prev) => {
      const exists = prev.some((app) => app.id === updatedApp.id);
      if (!exists) return [updatedApp, ...prev];
      return prev.map((app) =>
        app.id === updatedApp.id
          ? {
              ...app,
              ...updatedApp,
              resume: updatedApp.resume ?? app.resume,
              match_result: updatedApp.match_result ?? app.match_result,
            }
          : app
      );
    });
  }, []);

  const mergeApplicationPatch = useCallback((appId: number, patch: Partial<Application>) => {
    mutationEpochRef.current += 1;
    invalidatePaginatedCache("/applications/");
    invalidateRecruiterAnalytics();
    setApplications((prev) =>
      prev.map((app) => {
        if (app.id !== appId) return app;
        if (
          app.updated_at &&
          patch.updated_at &&
          new Date(app.updated_at).getTime() > new Date(patch.updated_at).getTime()
        ) {
          return app;
        }
        return { ...app, ...patch };
      })
    );
  }, []);

  const reconcileApplicationCollection = useCallback(async () => {
    try {
      const data = await fetchApi<PaginatedResponse<Application>>(
        DEFAULT_APPLICATIONS_ENDPOINT
      );
      seedPaginatedCache(DEFAULT_APPLICATIONS_ENDPOINT, data);
      setApplications(data.results);
      const statusCounts = data.facets?.status_counts ?? {};
      setWorkspaceTotals((current) => ({
        ...current,
        applications: data.count,
        pipeline: Object.entries(statusCounts).reduce(
          (total, [status, count]) =>
            status === "HIRED" || status === "REJECTED" ? total : total + Number(count),
          0
        ),
      }));
      lastLoadCompletedAtRef.current = Date.now();
    } catch {
      // The existing state remains usable while realtime reconnects.
    }
  }, []);

  useEffect(() => {
    if (!currentUser || isPlatformAdmin) return;
    const pendingChannel = supabase
      .channel(`recruiter-applications:${currentUser.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "applications_application",
        },
        (payload) => {
          const patch = payload.new as Partial<Application> & { id?: number };
          if (typeof patch.id === "number") {
            mergeApplicationPatch(patch.id, patch);
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "applications_application",
        },
        (payload) => {
          const applicationId = Number(payload.new.id);
          if (!Number.isFinite(applicationId)) return;
          void fetchApi<Application>(`/applications/${applicationId}/`)
            .then(onApplicationUpdated)
            .catch(() => {});
        }
      );
    const channel = subscribeToChannelSafely(supabase, pendingChannel, (status) => {
        applicationRealtimeConnectedRef.current = status === "SUBSCRIBED";
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          void reconcileApplicationCollection();
        }
      });

    const reconcileOnFocus = () => {
      if (
        document.visibilityState === "visible" &&
        !applicationRealtimeConnectedRef.current &&
        Date.now() - lastLoadCompletedAtRef.current > 30_000
      ) {
        void reconcileApplicationCollection();
      }
    };
    document.addEventListener("visibilitychange", reconcileOnFocus);
    const reconcileInterval = window.setInterval(() => {
      if (!applicationRealtimeConnectedRef.current) reconcileOnFocus();
    }, 30_000);

    return () => {
      applicationRealtimeConnectedRef.current = false;
      document.removeEventListener("visibilitychange", reconcileOnFocus);
      window.clearInterval(reconcileInterval);
      removeChannelSafely(supabase, channel);
    };
  }, [
    currentUser,
    isPlatformAdmin,
    mergeApplicationPatch,
    onApplicationUpdated,
    reconcileApplicationCollection,
    supabase,
  ]);

  const adjustTaskCounts = useCallback((openDelta: number, overdueDelta = 0) => {
    mutationEpochRef.current += 1;
    invalidatePaginatedCache("/applications/tasks/");
    invalidateRecruiterAnalytics();
    if (openDelta !== 0) {
      setOpenTasksCount((prev) => Math.max(0, prev + openDelta));
    }
    if (overdueDelta !== 0) {
      setOverdueTasksCount((prev) => Math.max(0, prev + overdueDelta));
    }
  }, []);

  const updateApplicationStatus = useCallback(
    async (
      app: Application,
      newStatus: ApplicationStatus,
      options?: StatusUpdateOptions
    ): Promise<Application> => {
      const currentSnapshot =
        applicationsRef.current.find((item) => item.id === app.id) ?? app;
      const nowIso = new Date().toISOString();
      const optimisticPatch: Partial<Application> = {
        status: newStatus,
        rejection_reason:
          newStatus === "REJECTED"
            ? options?.reason ?? currentSnapshot.rejection_reason ?? ""
            : "",
        rejection_note:
          newStatus === "REJECTED"
            ? options?.note ?? currentSnapshot.rejection_note ?? ""
            : "",
        updated_at: nowIso,
        latest_activity_at: nowIso,
      };

      const optimisticApp: Application = { ...currentSnapshot, ...optimisticPatch };

      // 1. Apply optimistic update immediately & invalidate any in-flight poll
      mutationEpochRef.current += 1;
      loadAbortRef.current?.abort();
      setApplications((prev) =>
        prev.map((item) => (item.id === app.id ? { ...item, ...optimisticPatch } : item))
      );
      setPendingApplicationIds((prev) => {
        const next = new Set(prev);
        next.add(app.id);
        return next;
      });

      let queuedRequest: Promise<CompactApplicationPatch> | null = null;
      try {
        const previousMutation = applicationMutationChainsRef.current.get(app.id);
        queuedRequest = (previousMutation
          ? previousMutation.catch(() => undefined)
          : Promise.resolve()
        ).then(() =>
          fetchApi<CompactApplicationPatch>(
            `/applications/${app.id}/status/?compact=1`,
            {
              method: "PATCH",
              body: JSON.stringify({
                status: newStatus,
                ...(newStatus === "REJECTED" && options?.reason
                  ? { rejection_reason: options.reason }
                  : {}),
                ...(newStatus === "REJECTED" && options?.note
                  ? { rejection_note: options.note }
                  : {}),
              }),
            }
          )
        );
        applicationMutationChainsRef.current.set(app.id, queuedRequest);
        const serverPatch = await queuedRequest;

        const reconciled: Partial<Application> = {
          status: serverPatch.status ?? newStatus,
          rejection_reason: serverPatch.rejection_reason ?? optimisticPatch.rejection_reason,
          rejection_note: serverPatch.rejection_note ?? optimisticPatch.rejection_note,
          ...(serverPatch.updated_at ? { updated_at: serverPatch.updated_at } : {}),
          ...(serverPatch.latest_activity_at !== undefined
            ? { latest_activity_at: serverPatch.latest_activity_at }
            : {}),
        };

        if (applicationMutationChainsRef.current.get(app.id) === queuedRequest) {
          mutationEpochRef.current += 1;
          invalidatePaginatedCache("/applications/");
          invalidateRecruiterAnalytics();
          setApplications((prev) =>
            prev.map((item) => (item.id === app.id ? { ...item, ...reconciled } : item))
          );
        }
        return { ...optimisticApp, ...reconciled };
      } catch (err) {
        // Roll back only if this application was not superseded by another optimistic change
        if (applicationMutationChainsRef.current.get(app.id) === queuedRequest) {
          mutationEpochRef.current += 1;
          setApplications((prev) =>
            prev.map((item) => (item.id === app.id ? currentSnapshot : item))
          );
        }
        throw err;
      } finally {
        const currentMutation = applicationMutationChainsRef.current.get(app.id);
        if (!queuedRequest || currentMutation === queuedRequest) {
          applicationMutationChainsRef.current.delete(app.id);
          setPendingApplicationIds((prev) => {
            const next = new Set(prev);
            next.delete(app.id);
            return next;
          });
        }
      }
    },
    []
  );

  const bulkUpdateApplicationStatus = useCallback(
    async (
      applicationIds: number[],
      newStatus: ApplicationStatus,
      options?: StatusUpdateOptions
    ): Promise<number> => {
      const uniqueIds = Array.from(new Set(applicationIds));
      if (uniqueIds.length === 0) return 0;

      const idSet = new Set(uniqueIds);
      const previousById = new Map<number, Application>();
      for (const app of applicationsRef.current) {
        if (idSet.has(app.id)) previousById.set(app.id, app);
      }

      const nowIso = new Date().toISOString();
      mutationEpochRef.current += 1;
      loadAbortRef.current?.abort();

      setApplications((prev) =>
        prev.map((item) =>
          idSet.has(item.id)
            ? {
                ...item,
                status: newStatus,
                rejection_reason:
                  newStatus === "REJECTED"
                    ? options?.reason ?? item.rejection_reason ?? ""
                    : "",
                rejection_note:
                  newStatus === "REJECTED"
                    ? options?.note ?? item.rejection_note ?? ""
                    : "",
                updated_at: nowIso,
                latest_activity_at: nowIso,
              }
            : item
        )
      );
      setPendingApplicationIds((prev) => {
        const next = new Set(prev);
        uniqueIds.forEach((id) => next.add(id));
        return next;
      });

      try {
        const patches = await fetchApi<CompactApplicationPatch[]>(
          "/applications/bulk/?compact=1",
          {
            method: "POST",
            body: JSON.stringify({
              application_ids: uniqueIds,
              status: newStatus,
              ...(newStatus === "REJECTED" && options?.reason
                ? { rejection_reason: options.reason }
                : {}),
              ...(newStatus === "REJECTED" && options?.note
                ? { rejection_note: options.note }
                : {}),
            }),
          }
        );

        const patchMap = new Map(patches.map((p) => [p.id, p]));
        mutationEpochRef.current += 1;
        invalidatePaginatedCache("/applications/");
        invalidateRecruiterAnalytics();
        setApplications((prev) =>
          prev.map((item) => {
            const p = patchMap.get(item.id);
            if (!p) return item;
            return {
              ...item,
              status: p.status ?? item.status,
              rejection_reason: p.rejection_reason ?? item.rejection_reason,
              rejection_note: p.rejection_note ?? item.rejection_note,
              ...(p.updated_at ? { updated_at: p.updated_at } : {}),
              ...(p.latest_activity_at !== undefined
                ? { latest_activity_at: p.latest_activity_at }
                : {}),
            };
          })
        );
        return patches.length;
      } catch (err) {
        mutationEpochRef.current += 1;
        setApplications((prev) =>
          prev.map((item) => previousById.get(item.id) ?? item)
        );
        throw err;
      } finally {
        setPendingApplicationIds((prev) => {
          const next = new Set(prev);
          uniqueIds.forEach((id) => next.delete(id));
          return next;
        });
      }
    },
    []
  );

  const updateJobStatusOptimistic = useCallback(
    async (job: Job, action: JobLifecycleAction): Promise<Job | null> => {
      const prevJobs = jobsRef.current;
      const prevApps = applicationsRef.current;

      mutationEpochRef.current += 1;
      loadAbortRef.current?.abort();

      if (action === "close") {
        setJobs((prev) =>
          prev.map((j) =>
            j.id === job.id ? { ...j, status: "CLOSED", updated_at: new Date().toISOString() } : j
          )
        );
      } else if (action === "reopen") {
        setJobs((prev) =>
          prev.map((j) =>
            j.id === job.id ? { ...j, status: "PUBLISHED", updated_at: new Date().toISOString() } : j
          )
        );
      } else {
        setJobs((prev) => prev.filter((j) => j.id !== job.id));
        setApplications((prev) => prev.filter((a) => a.job !== job.id));
      }

      try {
        if (action === "close") {
          const updated = await fetchApi<Job>(`/jobs/${job.id}/close/`, { method: "POST" });
          mutationEpochRef.current += 1;
          invalidatePaginatedCache("/jobs/");
          invalidateRecruiterAnalytics();
          setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
          return updated;
        }
        if (action === "reopen") {
          const updated = await fetchApi<Job>(`/jobs/${job.id}/reopen/`, { method: "POST" });
          mutationEpochRef.current += 1;
          invalidatePaginatedCache("/jobs/");
          invalidateRecruiterAnalytics();
          setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
          return updated;
        }
        if (action === "archive") {
          await fetchApi(`/jobs/${job.id}/archive/`, { method: "POST" });
          mutationEpochRef.current += 1;
          invalidatePaginatedCache("/jobs/");
          invalidatePaginatedCache("/archived-jobs/");
          invalidatePaginatedCache("/applications/");
          invalidateRecruiterAnalytics();
          return null;
        }
        await fetchApi(`/jobs/${job.id}/`, { method: "DELETE" });
        mutationEpochRef.current += 1;
        invalidatePaginatedCache("/jobs/");
        invalidateRecruiterAnalytics();
        return null;
      } catch (err) {
        mutationEpochRef.current += 1;
        setJobs(prevJobs);
        setApplications(prevApps);
        throw err;
      }
    },
    []
  );

  const value = useMemo(
    () => ({
      currentUser,
      authChecked,
      anonymize,
      setAnonymize,
      jobs,
      applications,
      analytics,
      refreshAnalytics,
      workspaceTotals,
      teamMembers,
      openTasksCount,
      overdueTasksCount,
      pendingApplicationIds,
      backendOnline,
      loading,
      loadData,
      ensureTeamMembers,
      onJobCreated,
      onJobUpdated,
      onJobArchived,
      onApplicationUpdated,
      mergeApplicationPatch,
      updateApplicationStatus,
      bulkUpdateApplicationStatus,
      updateJobStatusOptimistic,
      adjustTaskCounts,
      handleLogout,
      updateCurrentUserIdentity,
      isCreateJobOpen,
      setIsCreateJobOpen,
    }),
    [
      currentUser,
      authChecked,
      anonymize,
      jobs,
      applications,
      analytics,
      refreshAnalytics,
      workspaceTotals,
      teamMembers,
      openTasksCount,
      overdueTasksCount,
      pendingApplicationIds,
      backendOnline,
      loading,
      loadData,
      ensureTeamMembers,
      onJobCreated,
      onJobUpdated,
      onJobArchived,
      onApplicationUpdated,
      mergeApplicationPatch,
      updateApplicationStatus,
      bulkUpdateApplicationStatus,
      updateJobStatusOptimistic,
      adjustTaskCounts,
      handleLogout,
      updateCurrentUserIdentity,
      isCreateJobOpen,
    ]
  );

  return <RecruiterContext.Provider value={value}>{children}</RecruiterContext.Provider>;
}

export function useRecruiter(): RecruiterContextValue {
  const ctx = useContext(RecruiterContext);
  if (!ctx) {
    throw new Error("useRecruiter must be used within a RecruiterProvider");
  }
  return ctx;
}
