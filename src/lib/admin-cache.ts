"use client";

import {
  fetchApi,
  fetchCommunicationTemplatesCached,
  registerSessionCacheClearListener,
} from "@/lib/api";
import { prefetchPaginatedPage } from "@/hooks/use-paginated-api";
import type { RecruiterAnalytics } from "@/types/application";

export const DEFAULT_JOBS_ENDPOINT = "/jobs/?page=1&page_size=20&status=PUBLISHED";
export const DEFAULT_APPLICATIONS_ENDPOINT =
  "/applications/?page=1&page_size=20&ordering=-applied_at";
export const DEFAULT_PIPELINE_ENDPOINT =
  "/applications/?page=1&page_size=20&ordering=-match_result__match_score";
export const DEFAULT_TASKS_ENDPOINT =
  "/applications/tasks/?status=open&assigned_to=all&page=1&page_size=20";
export const DEFAULT_TALENT_POOL_ENDPOINT =
  "/applications/talent-pool/?min_score=70&page=1&page_size=20&ordering=-match_result__match_score";

const ANALYTICS_TTL_MS = 30_000;
const MONITORING_TTL_MS = 30_000;
const PLATFORM_TTL_MS = 60_000;

export interface MonitoringBundle {
  overview: unknown;
  points: unknown[];
  failedWork: unknown[];
  securityEvents: unknown[];
  fetchedAt: number;
}

export interface PlatformDirectoryBundle {
  companies: unknown[];
  staffByKey: Record<string, unknown[]>;
  fetchedAt: number;
}

let analyticsEntry: { value: RecruiterAnalytics; expiresAt: number } | null = null;
let analyticsInFlight: Promise<RecruiterAnalytics> | null = null;

const monitoringCache = new Map<"24h" | "7d", MonitoringBundle>();
const monitoringInFlight = new Map<"24h" | "7d", Promise<MonitoringBundle>>();

let platformCache: PlatformDirectoryBundle | null = null;
let platformInFlight: Promise<PlatformDirectoryBundle> | null = null;

const prefetchedChunks = new Set<string>();

export function clearAllAdminCaches() {
  analyticsEntry = null;
  analyticsInFlight = null;
  monitoringCache.clear();
  monitoringInFlight.clear();
  platformCache = null;
  platformInFlight = null;
}

registerSessionCacheClearListener(clearAllAdminCaches);

// --- Recruiter Analytics ---

export function peekRecruiterAnalytics(): RecruiterAnalytics | null {
  return analyticsEntry?.value ?? null;
}

export function isRecruiterAnalyticsFresh(): boolean {
  return Boolean(analyticsEntry && analyticsEntry.expiresAt > Date.now());
}

export function seedRecruiterAnalytics(value: RecruiterAnalytics) {
  analyticsEntry = {
    value,
    expiresAt: Date.now() + ANALYTICS_TTL_MS,
  };
}

export function invalidateRecruiterAnalytics() {
  if (analyticsEntry) {
    analyticsEntry = { ...analyticsEntry, expiresAt: 0 };
  }
}

export async function fetchRecruiterAnalyticsCached(
  force = false
): Promise<RecruiterAnalytics> {
  if (!force && analyticsEntry && analyticsEntry.expiresAt > Date.now()) {
    return analyticsEntry.value;
  }
  if (!force && analyticsInFlight) {
    return analyticsInFlight;
  }
  const request = fetchApi<RecruiterAnalytics>("/applications/analytics/")
    .then((data) => {
      seedRecruiterAnalytics(data);
      return data;
    })
    .finally(() => {
      if (analyticsInFlight === request) analyticsInFlight = null;
    });
  analyticsInFlight = request;
  return request;
}

// --- Super Admin Monitoring ---

export function peekMonitoringCache(range: "24h" | "7d"): MonitoringBundle | null {
  return monitoringCache.get(range) ?? null;
}

export function isMonitoringFresh(range: "24h" | "7d"): boolean {
  const entry = monitoringCache.get(range);
  return Boolean(entry && Date.now() - entry.fetchedAt < MONITORING_TTL_MS);
}

export function setMonitoringCache(
  range: "24h" | "7d",
  bundle: Omit<MonitoringBundle, "fetchedAt"> & { fetchedAt?: number }
) {
  monitoringCache.set(range, {
    ...bundle,
    fetchedAt: bundle.fetchedAt ?? Date.now(),
  });
}

export async function fetchMonitoringBundle(
  range: "24h" | "7d",
  eventFilter = "",
  force = false
): Promise<MonitoringBundle> {
  const needle = eventFilter.trim();
  const canUseCache = !force && !needle;
  if (canUseCache && isMonitoringFresh(range)) {
    return monitoringCache.get(range)!;
  }
  if (canUseCache && monitoringInFlight.has(range)) {
    return monitoringInFlight.get(range)!;
  }

  const hours = range === "7d" ? 168 : 24;
  const request = Promise.all([
    fetchApi<unknown>("/platform/monitoring/overview/"),
    fetchApi<{ points: unknown[] }>(`/platform/monitoring/timeseries/?range=${range}`),
    fetchApi<{ items: unknown[] }>("/platform/monitoring/failed-work/").catch(() => ({
      items: [],
    })),
    fetchApi<{ events: unknown[] }>(
      `/platform/monitoring/security-events/?hours=${hours}${
        needle ? `&action=${encodeURIComponent(needle)}` : ""
      }`
    ).catch(() => ({ events: [] })),
  ])
    .then(([overview, series, failedRes, eventsRes]) => {
      const bundle: MonitoringBundle = {
        overview,
        points: series.points || [],
        failedWork: failedRes.items || [],
        securityEvents: eventsRes.events || [],
        fetchedAt: Date.now(),
      };
      if (!needle) {
        monitoringCache.set(range, bundle);
      }
      return bundle;
    })
    .finally(() => {
      if (monitoringInFlight.get(range) === request) {
        monitoringInFlight.delete(range);
      }
    });

  if (!needle) {
    monitoringInFlight.set(range, request);
  }
  return request;
}

// --- Super Admin Platform Directory ---

export function peekPlatformDirectory(): PlatformDirectoryBundle | null {
  return platformCache;
}

export function isPlatformDirectoryFresh(): boolean {
  return Boolean(platformCache && Date.now() - platformCache.fetchedAt < PLATFORM_TTL_MS);
}

export function setPlatformDirectoryCache(bundle: PlatformDirectoryBundle) {
  platformCache = bundle;
}

export function groupStaffByCompany<T extends { company: number | null }>(
  rows: T[]
): Record<string, T[]> {
  const grouped: Record<string, T[]> = { unassigned: [] };
  for (const row of rows) {
    const bucket = row.company == null ? "unassigned" : String(row.company);
    if (!grouped[bucket]) grouped[bucket] = [];
    grouped[bucket].push(row);
  }
  return grouped;
}

export async function fetchPlatformDirectoryBundle(
  force = false
): Promise<PlatformDirectoryBundle> {
  if (!force && isPlatformDirectoryFresh()) {
    return platformCache!;
  }
  if (!force && platformInFlight) {
    return platformInFlight;
  }

  const request = Promise.all([
    fetchApi<Array<{ id: number }>>("/platform/companies/"),
    fetchApi<Array<{ company: number | null }>>("/platform/staff/"),
  ])
    .then(([companies, allStaff]) => {
      const grouped = groupStaffByCompany(allStaff);
      for (const company of companies) {
        const key = String(company.id);
        if (!grouped[key]) grouped[key] = [];
      }
      const bundle: PlatformDirectoryBundle = {
        companies,
        staffByKey: grouped,
        fetchedAt: Date.now(),
      };
      platformCache = bundle;
      return bundle;
    })
    .finally(() => {
      if (platformInFlight === request) {
        platformInFlight = null;
      }
    });

  platformInFlight = request;
  return request;
}

// --- Sidebar Hover / Focus Prefetcher (JS Chunk + Data) ---

function prefetchChunk(key: string, loader: () => Promise<unknown>) {
  if (prefetchedChunks.has(key)) return;
  prefetchedChunks.add(key);
  void loader().catch(() => {
    prefetchedChunks.delete(key);
  });
}

export function prefetchAdminView(viewId: string, isSuperAdmin: boolean): void {
  if (isSuperAdmin) {
    if (viewId === "platform") {
      prefetchChunk("platform", () => import("@/components/recruiter/PlatformManagement"));
      void fetchPlatformDirectoryBundle().catch(() => {});
      return;
    }
    if (viewId === "system") {
      prefetchChunk("system", () => import("@/components/recruiter/SystemMonitoring"));
      void fetchMonitoringBundle("24h").catch(() => {});
      return;
    }
    if (viewId === "account") {
      prefetchChunk("account", () => import("@/components/account/AdminAccountSettings"));
    }
    return;
  }

  switch (viewId) {
    case "dashboard":
      prefetchChunk("dashboard", () => import("@/components/recruiter/DashboardOverview"));
      void fetchRecruiterAnalyticsCached().catch(() => {});
      break;
    case "jobs":
      prefetchChunk("jobs", () => import("@/components/recruiter/JobsView"));
      prefetchPaginatedPage(DEFAULT_JOBS_ENDPOINT);
      break;
    case "applicants":
      prefetchChunk("applicants", () => import("@/components/recruiter/AllApplicantsView"));
      prefetchPaginatedPage(DEFAULT_APPLICATIONS_ENDPOINT);
      break;
    case "pipeline":
      prefetchChunk("pipeline", () => import("@/components/recruiter/RecruitmentPipelineView"));
      prefetchPaginatedPage(DEFAULT_PIPELINE_ENDPOINT);
      break;
    case "tasks":
      prefetchChunk("tasks", () => import("@/components/recruiter/TasksHubView"));
      prefetchPaginatedPage(DEFAULT_TASKS_ENDPOINT);
      break;
    case "talent-pool":
      prefetchChunk("talent-pool", () => import("@/components/recruiter/TalentPoolView"));
      prefetchPaginatedPage(DEFAULT_TALENT_POOL_ENDPOINT);
      break;
    case "templates":
      prefetchChunk("templates", () => import("@/components/recruiter/MessageTemplatesView"));
      void fetchCommunicationTemplatesCached().catch(() => {});
      break;
    case "account":
      prefetchChunk("account", () => import("@/components/account/AdminAccountSettings"));
      break;
  }
}
