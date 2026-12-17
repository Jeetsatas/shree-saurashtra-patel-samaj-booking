import { mutate } from "swr";

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const SESSION_CACHE_KEY = "ps_admin_cache_v1";
const adminClientCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<any>>();
let sessionHydrated = false;

function hydrateFromSession() {
  if (sessionHydrated || typeof window === "undefined") return;
  sessionHydrated = true;
  try {
    const raw = window.sessionStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, CacheEntry<unknown>>;
    if (parsed && typeof parsed === "object") {
      for (const [k, v] of Object.entries(parsed)) {
        if (v && typeof v === "object" && "data" in v && "timestamp" in v) {
          adminClientCache.set(k, v);
        }
      }
    }
  } catch {
    // Ignore corrupt or unavailable sessionStorage
  }
}

function isLightweightSessionKey(key: string): boolean {
  return (
    key.includes("/api/auth/me") ||
    key.includes("/api/facilities") ||
    key.includes("/api/discounts") ||
    key.includes("/api/services") ||
    key.includes("/api/settings")
  );
}

function persistToSession() {
  if (typeof window === "undefined") return;
  try {
    const obj: Record<string, CacheEntry<unknown>> = {};
    adminClientCache.forEach((v, k) => {
      // Only persist small static/auth entries; skip large bookings/reports payloads to prevent main-thread JSON.stringify freezes
      if (isLightweightSessionKey(k)) {
        obj[k] = v;
      }
    });
    window.sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore storage quota issues in strict private modes
  }
}

// Default cache TTL for static metadata (facilities, discounts, services): 60 seconds
const STATIC_TTL_MS = 60 * 1000;

export function getAdminCachedData<T>(key: string): T | undefined {
  if (typeof window === "undefined") return undefined;
  hydrateFromSession();
  const entry = adminClientCache.get(key);
  return entry ? (entry.data as T) : undefined;
}

export function setAdminCachedData<T>(key: string, value: T): void {
  hydrateFromSession();
  adminClientCache.set(key, { data: value, timestamp: Date.now() });
  persistToSession();
}

export function clearAdminClientCache(): void {
  adminClientCache.clear();
  inFlightRequests.clear();
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(SESSION_CACHE_KEY);
    } catch {
      // Ignore storage errors
    }
    try {
      mutate((key) => typeof key === "string" && key.startsWith("/api/"), undefined, {
        revalidate: true,
      });
    } catch {
      // Ignore if SWR cache not mounted yet
    }
  }
}

export function swrAdminFetcher<T = any>(url: string): Promise<T> {
  return fetchAdminJson<T>(url, { ttlMs: 3000 });
}

/**
 * Dispatch real-time booking update notification across browser tabs and components
 */
export function notifyBookingsUpdated(): void {
  if (typeof window === "undefined") return;
  clearAdminClientCache();
  try {
    localStorage.setItem("ps_bookings_version", Date.now().toString());
  } catch {
    // Ignore storage quota issues in strict private modes
  }
  window.dispatchEvent(new CustomEvent("ps_booking_changed"));
}

export async function fetchAdminJson<T>(
  url: string,
  options?: { forceRefresh?: boolean; ttlMs?: number; retries?: number }
): Promise<T> {
  const isStatic =
    url.includes("/api/facilities") ||
    url.includes("/api/discounts") ||
    url.includes("/api/services") ||
    url.includes("/api/settings") ||
    url.includes("/api/auth/me");

  const effectiveTtl = options?.ttlMs ?? (isStatic ? STATIC_TTL_MS : 0);

  // Return unexpired cache if available and not forcing refresh
  if (!options?.forceRefresh && effectiveTtl > 0) {
    const cached = adminClientCache.get(url);
    if (cached && Date.now() - cached.timestamp < effectiveTtl) {
      return cached.data as T;
    }
  }

  // Deduplicate in-flight requests to avoid concurrent duplicate network fetches
  if (inFlightRequests.has(url)) {
    return inFlightRequests.get(url) as Promise<T>;
  }

  const fetchPromise = (async () => {
    let lastError: any = null;
    const maxAttempts = options?.retries ?? 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 25000) : null;
      try {
        const response = await fetch(url, {
          cache: "no-store",
          signal: controller ? controller.signal : undefined,
        });
        if (timeoutId) clearTimeout(timeoutId);
        const contentType = response.headers.get("content-type") || "";

        let data: any = null;
        if (contentType.includes("application/json")) {
          data = await response.json();
        } else {
          // If server returned HTML (e.g. 504 / 500 Vercel error page), avoid SyntaxError
          const text = await response.text();
          if (!response.ok) {
            throw new Error(`Server returned status ${response.status}`);
          }
          try {
            data = JSON.parse(text);
          } catch {
            throw new Error(`Invalid response format from server (${response.status})`);
          }
        }

        if (!response.ok) {
          throw new Error(data?.error || `Request failed (${response.status})`);
        }

        setAdminCachedData(url, data);
        return data as T;
      } catch (err: any) {
        if (timeoutId) clearTimeout(timeoutId);
        lastError = err;
        if (attempt < maxAttempts) {
          // Wait briefly before retry to ride out transient cold-start or connection blip
          await new Promise((r) => setTimeout(r, 400 * attempt));
        }
      }
    }

    // Fallback gracefully to stale cached data if all attempts fail so UI never goes blank
    const fallbackCached = adminClientCache.get(url);
    if (fallbackCached?.data) {
      console.warn(`[admin-client-cache] Falling back to cached data for ${url} after error:`, lastError);
      return fallbackCached.data as T;
    }

    throw lastError;
  })().finally(() => {
    inFlightRequests.delete(url);
  });

  inFlightRequests.set(url, fetchPromise);
  return fetchPromise;
}
