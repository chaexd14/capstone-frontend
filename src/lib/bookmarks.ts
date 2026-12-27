import type { Job } from "@/types/job";

export const BOOKMARKED_JOBS_STORAGE_KEY = "talentmatch_bookmarked_jobs";

export function readBookmarkedJobIds(): Set<number> {
  if (typeof window === "undefined") return new Set<number>();
  try {
    const raw = localStorage.getItem(BOOKMARKED_JOBS_STORAGE_KEY);
    if (!raw) return new Set<number>();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set<number>();
    const validIds = parsed.filter(
      (value): value is number =>
        typeof value === "number" && Number.isInteger(value) && value > 0
    );
    return new Set<number>(validIds);
  } catch {
    return new Set<number>();
  }
}

export function writeBookmarkedJobIds(ids: Set<number>): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(BOOKMARKED_JOBS_STORAGE_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // Ignore storage write errors
  }
}

export function pruneStaleBookmarks(
  bookmarkedIds: Set<number>,
  validJobs: Pick<Job, "id" | "status">[]
): Set<number> {
  const validJobIds = new Set(
    validJobs
      .filter((job) => job.status !== "ARCHIVED" && job.status !== "DRAFT")
      .map((job) => job.id)
  );
  const next = new Set<number>();
  for (const id of bookmarkedIds) {
    if (validJobIds.has(id)) {
      next.add(id);
    }
  }
  return next;
}

export function setsEqual(a: Set<number>, b: Set<number>): boolean {
  if (a.size !== b.size) return false;
  for (const value of a) {
    if (!b.has(value)) return false;
  }
  return true;
}
