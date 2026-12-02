/**
 * Offline cache (PWA) helpers shared by the service-worker registration and every page that clears site data.
 *
 * public/sw.js keeps one Cache Storage entry per deploy (`opportunity-compass-<version>`) holding route shells, the
 * offline page, static assets and — the only entries tied to a student — the public detail pages of the opportunities
 * the student saved. Anything that clears this browser's data must also call clearOfflineCaches(), otherwise those
 * saved-quest pages would outlive "Delete everything" / "Sign out and remove my data".
 *
 * "Saved" here means the Quest Board saved list plus the opportunities in the Quest Journal (any profile in this browser).
 *
 * The functions take their browser dependencies as optional arguments so they can be unit-tested with fakes.
 */

import { loadJournal, loadSavedOpportunityIds } from "./store";

/** Prefix of every cache this site's worker creates (also matches the older fixed name `opportunity-compass-shell-v1`). */
export const OFFLINE_CACHE_PREFIX = "opportunity-compass-";

/** Worker script path. The version travels in the query string, which the worker reads from `self.location.search`. */
export const SERVICE_WORKER_PATH = "/sw.js";

/** Version strings the worker accepts as part of a cache name (same rule as public/sw.js). */
const VERSION_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Reduces any build identifier to the characters the worker accepts; returns "unversioned" when nothing is left. */
export function sanitizeWorkerVersion(raw: string | undefined | null): string {
  const cleaned = (raw ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  return VERSION_PATTERN.test(cleaned) ? cleaned : "unversioned";
}

/**
 * Registration URL for this deploy. A new deploy changes the URL, so the browser installs a fresh worker, which builds a
 * fresh cache and deletes the previous deploy's cache on activation.
 */
export function serviceWorkerUrl(version: string | undefined | null = process.env.NEXT_PUBLIC_SW_VERSION): string {
  return `${SERVICE_WORKER_PATH}?v=${encodeURIComponent(sanitizeWorkerVersion(version))}`;
}

export function isOfflineCacheName(name: string): boolean {
  return name.startsWith(OFFLINE_CACHE_PREFIX);
}

/** Quest ids the worker will cache (same rule as public/sw.js); anything else is dropped before messaging it. */
export function cacheableQuestIds(ids: readonly unknown[]): string[] {
  return Array.from(new Set(ids.filter((id): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(id))));
}

/** Quest ids to keep offline: saved on the Quest Board or in the Quest Journal. */
export function offlineQuestIds(saved: readonly unknown[] = loadSavedOpportunityIds(), journalOpportunityIds: readonly unknown[] = loadJournal().map((entry) => entry.opportunity_id)): string[] {
  return cacheableQuestIds([...saved, ...journalOpportunityIds]);
}

type CacheStorageLike = Pick<CacheStorage, "keys" | "delete">;
type WorkerLike = { postMessage(message: unknown): void };
type RegistrationLike = { active?: WorkerLike | null; waiting?: WorkerLike | null; installing?: WorkerLike | null };
type ServiceWorkerContainerLike = {
  controller?: WorkerLike | null;
  getRegistration(): Promise<RegistrationLike | undefined>;
};

export type OfflineCacheDeps = {
  caches?: CacheStorageLike | null;
  serviceWorker?: ServiceWorkerContainerLike | null;
};

function browserDeps(): Required<OfflineCacheDeps> {
  return {
    caches: typeof caches !== "undefined" ? caches : null,
    serviceWorker: typeof navigator !== "undefined" && "serviceWorker" in navigator ? navigator.serviceWorker : null,
  };
}

async function workersOf(serviceWorker: ServiceWorkerContainerLike | null | undefined): Promise<WorkerLike[]> {
  if (!serviceWorker) return [];
  const workers = new Set<WorkerLike>();
  if (serviceWorker.controller) workers.add(serviceWorker.controller);
  try {
    const registration = await serviceWorker.getRegistration();
    for (const worker of [registration?.active, registration?.waiting, registration?.installing]) if (worker) workers.add(worker);
  } catch { /* No registration: nothing to tell. */ }
  return [...workers];
}

/**
 * Deletes every Cache Storage entry this site's worker created and tells the worker(s) to drop what they hold.
 * The worker then re-caches only the empty route shells (no student data) so offline navigation keeps working.
 * Never throws: clearing localStorage has already happened and must still be reported as done.
 */
export async function clearOfflineCaches(deps: OfflineCacheDeps = browserDeps()): Promise<void> {
  // Delete first (works even without an active worker), then let the worker clear again — catching a write that was
  // in flight — and rebuild its empty shells.
  if (deps.caches) {
    try {
      const names = await deps.caches.keys();
      await Promise.all(names.filter(isOfflineCacheName).map((name) => deps.caches!.delete(name)));
    } catch { /* Cache Storage blocked (private mode): nothing was stored there. */ }
  }
  for (const worker of await workersOf(deps.serviceWorker)) {
    try { worker.postMessage({ type: "CLEAR" }); } catch { /* Worker gone: the deletion above already applied. */ }
  }
}

/**
 * Tells the worker which saved opportunities to keep offline. The worker caches the listed quest pages and removes every
 * other quest page, so unsaving an opportunity also removes it from the offline cache.
 */
export async function syncSavedQuestCache(ids: readonly unknown[], options: { refresh?: boolean } = {}, deps: OfflineCacheDeps = browserDeps()): Promise<void> {
  const message = { type: "SYNC_SAVED_QUESTS", ids: cacheableQuestIds(ids), refresh: options.refresh === true };
  for (const worker of await workersOf(deps.serviceWorker)) {
    try { worker.postMessage(message); } catch { /* Next sync will retry. */ }
  }
}
