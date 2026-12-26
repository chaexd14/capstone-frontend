"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchApi,
  registerSessionCacheClearListener,
  type PaginatedResponse,
} from "@/lib/api";

const FRESH_TTL_MS = 30_000;
const STALE_TTL_MS = 300_000;
const MAX_CACHE_ENTRIES = 60;

interface CacheEntry {
  freshUntil: number;
  staleUntil: number;
  value: PaginatedResponse<unknown>;
}

const responseCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<PaginatedResponse<unknown>>>();

registerSessionCacheClearListener(() => {
  responseCache.clear();
  inFlight.clear();
});

function awaitWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException("The request was aborted.", "AbortError"));
  }

  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new DOMException("The request was aborted.", "AbortError"));
    signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

function cacheResponse<R extends PaginatedResponse<unknown>>(key: string, value: R) {
  if (responseCache.size >= MAX_CACHE_ENTRIES && !responseCache.has(key)) {
    const oldest = responseCache.keys().next().value;
    if (oldest) responseCache.delete(oldest);
  }
  const now = Date.now();
  responseCache.set(key, {
    freshUntil: now + FRESH_TTL_MS,
    staleUntil: now + STALE_TTL_MS,
    value,
  });
}

export function seedPaginatedCache<R extends PaginatedResponse<unknown>>(
  endpoint: string,
  value: R
) {
  cacheResponse(endpoint, value);
}

export function peekPaginatedCache<R extends PaginatedResponse<unknown>>(
  endpoint: string | null
): { value: R; isFresh: boolean } | null {
  if (!endpoint) return null;
  const entry = responseCache.get(endpoint);
  if (!entry) return null;
  const now = Date.now();
  if (entry.staleUntil <= now) {
    responseCache.delete(endpoint);
    return null;
  }
  return {
    value: entry.value as R,
    isFresh: entry.freshUntil > now,
  };
}

export function invalidatePaginatedCache(prefix?: string) {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) responseCache.delete(key);
  }
}

async function loadPage<R extends PaginatedResponse<unknown>>(
  endpoint: string,
  signal?: AbortSignal,
  force = false
): Promise<R> {
  const cached = peekPaginatedCache<R>(endpoint);
  if (!force && cached?.isFresh) {
    return cached.value;
  }
  const pending = inFlight.get(endpoint);
  if (!force && pending) {
    return awaitWithAbort(pending as Promise<R>, signal);
  }

  // The shared request must not inherit an individual component's AbortSignal.
  // React Strict Mode intentionally mounts, cleans up, and remounts effects; tying
  // the deduplicated promise to the first mount leaves the second with an aborted
  // promise and an empty collection.
  const request = fetchApi<R>(endpoint)
    .then((value) => {
      cacheResponse(endpoint, value);
      return value;
    })
    .finally(() => {
      if (inFlight.get(endpoint) === request) inFlight.delete(endpoint);
    });
  inFlight.set(endpoint, request as Promise<PaginatedResponse<unknown>>);
  return awaitWithAbort(request, signal);
}

export function prefetchPaginatedPage<R extends PaginatedResponse<unknown>>(
  endpoint: string
): void {
  const cached = peekPaginatedCache<R>(endpoint);
  if (cached?.isFresh || inFlight.has(endpoint)) return;
  void loadPage<R>(endpoint).catch(() => {});
}

interface PaginatedState<R> {
  endpoint: string | null;
  data: R | null;
  error: string;
  fetching: boolean;
}

export function usePaginatedApi<
  T,
  R extends PaginatedResponse<T> = PaginatedResponse<T>,
>(endpoint: string | null) {
  const [state, setState] = useState<PaginatedState<R>>(() => {
    const cached = peekPaginatedCache<R>(endpoint);
    return {
      endpoint: cached ? endpoint : null,
      data: cached?.value ?? null,
      error: "",
      fetching: Boolean(endpoint) && !cached?.isFresh,
    };
  });
  const requestRef = useRef(0);

  const cachedNow = peekPaginatedCache<R>(endpoint);
  const resolvedData: R | null =
    state.endpoint === endpoint
      ? state.data
      : cachedNow
        ? cachedNow.value
        : state.data;
  const resolvedError = state.endpoint === endpoint ? state.error : "";
  const isFresh = Boolean(cachedNow?.isFresh);
  const isFetching = Boolean(endpoint) && (!isFresh && (state.endpoint !== endpoint || state.fetching));
  const loading = Boolean(endpoint) && resolvedData === null && !resolvedError;

  const setData: React.Dispatch<React.SetStateAction<R | null>> = useCallback(
    (updater) => {
      setState((prev) => {
        const base =
          prev.endpoint === endpoint
            ? prev.data
            : peekPaginatedCache<R>(endpoint)?.value ?? prev.data;
        const nextData =
          typeof updater === "function"
            ? (updater as (current: R | null) => R | null)(base)
            : updater;
        if (endpoint && nextData) {
          cacheResponse(endpoint, nextData);
        }
        return {
          endpoint,
          data: nextData,
          error: "",
          fetching: prev.fetching,
        };
      });
    },
    [endpoint]
  );

  const refresh = useCallback(
    async (force = true) => {
      if (!endpoint) return;
      const requestId = ++requestRef.current;
      const controller = new AbortController();
      setState((prev) => ({
        ...prev,
        endpoint,
        error: "",
        fetching: true,
      }));
      try {
        const value = await loadPage<R>(endpoint, controller.signal, force);
        if (requestId === requestRef.current) {
          setState({
            endpoint,
            data: value,
            error: "",
            fetching: false,
          });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (requestId === requestRef.current) {
          setState((prev) => ({
            ...prev,
            endpoint,
            error: err instanceof Error ? err.message : "The data could not be loaded.",
            fetching: false,
          }));
        }
      }
      return () => controller.abort();
    },
    [endpoint]
  );

  useEffect(() => {
    if (!endpoint) return;
    const cached = peekPaginatedCache<R>(endpoint);
    if (cached?.isFresh) {
      return;
    }

    const requestId = ++requestRef.current;
    const controller = new AbortController();
    void loadPage<R>(endpoint, controller.signal, !cached)
      .then((value) => {
        if (requestId === requestRef.current && !controller.signal.aborted) {
          setState({
            endpoint,
            data: value,
            error: "",
            fetching: false,
          });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted || requestId !== requestRef.current) return;
        setState((prev) => ({
          ...prev,
          endpoint,
          error: err instanceof Error ? err.message : "The data could not be loaded.",
          fetching: false,
        }));
      });

    return () => controller.abort();
  }, [endpoint]);

  return {
    data: resolvedData,
    loading,
    isFetching,
    error: resolvedError,
    refresh,
    setData,
  };
}
