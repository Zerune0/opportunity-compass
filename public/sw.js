// Opportunity Compass offline worker. Registered by app/pwa-register.tsx as `/sw.js?v=<deploy id>` (lib/pwa-cache.ts).
//
// What it stores (one cache per deploy, named opportunity-compass-<v>):
// - route shells: server HTML for /, /quests, /map, /passport, /journal, /data. Student data lives in localStorage and
//   is added by the browser after load, so these shells contain no personal data;
// - /offline.html, the manifest, icons and the /_next/static assets those pages reference;
// - public Quest detail pages, ONLY for the opportunities the student saved (sent by the page as SYNC_SAVED_QUESTS).
//   Unsaving removes the page; "Delete everything" / signing out sends CLEAR and deletes the caches.
// It never stores query-string URLs, other pages (e.g. /account, /admin/*), RSC/data requests or authorized requests.
// A new deploy registers a new URL, so a new worker installs, and activation deletes every older cache.

const PREFIX = "opportunity-compass-";
const RAW_VERSION = new URL(self.location.href).searchParams.get("v") || "";
const VERSION = PREFIX + (/^[A-Za-z0-9_-]{1,64}$/.test(RAW_VERSION) ? RAW_VERSION : "unversioned");
const OFFLINE_PAGE = "/offline.html";
const SHELLS = ["/", "/quests", "/map", "/passport", "/journal", "/data"];
const ARCADE_ART = ["/arcade/compass-mark.webp", "/arcade/mountains.svg", "/arcade/ground.svg", "/arcade/landscape.svg", "/arcade/city.svg"];
const PRECACHE = [...SHELLS, OFFLINE_PAGE, "/manifest.webmanifest", "/icons/compass-192.png", "/icons/compass-512.png", "/icons/compass-maskable-512.png", ...ARCADE_ART];
const QUEST_ID = /^[A-Za-z0-9_-]{1,120}$/;
const QUEST_PATH = /^\/quests\/[A-Za-z0-9_-]{1,120}$/;

// Cache changes that involve saved quests run one at a time, so a CLEAR can never be overtaken by a quest page that
// was still downloading when it arrived.
let queue = Promise.resolve();
function serial(task) {
  queue = queue.then(task, task).catch(() => {});
  return queue;
}

const isHtml = (response) => response.ok && !response.redirected && (response.headers.get("content-type") || "").includes("text/html");

async function cachePageAssets(cache, paths) {
  const assets = new Set();
  for (const path of paths) {
    const response = await cache.match(path);
    if (!response) continue;
    const html = await response.text();
    for (const match of html.matchAll(/(?:src|href)=["']([^"']*\/_next\/static\/[^"']+)["']/g)) {
      const url = new URL(match[1], self.location.origin);
      if (url.origin === self.location.origin && !url.search) assets.add(url.href);
    }
  }
  await Promise.all([...assets].map(async (assetUrl) => {
    try {
      if (await cache.match(assetUrl)) return;
      const response = await fetch(assetUrl);
      if (response.ok) await cache.put(assetUrl, response);
    } catch { /* A failed optional asset must not prevent the app shell installing. */ }
  }));
}

async function precache() {
  const cache = await caches.open(VERSION);
  await cache.addAll(PRECACHE);
  await cachePageAssets(cache, [...SHELLS, OFFLINE_PAGE]);
}

async function deleteSiteCaches(keep) {
  const keys = await caches.keys();
  await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== keep).map((key) => caches.delete(key)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(deleteSiteCaches(VERSION).then(() => self.clients.claim()));
});

async function syncSavedQuests(ids, refresh) {
  const cache = await caches.open(VERSION);
  const wanted = new Set(ids.map((id) => `/quests/${id}`));
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (QUEST_PATH.test(path) && !wanted.has(path)) await cache.delete(request);
  }
  for (const path of wanted) {
    if (!refresh && await cache.match(path)) continue;
    try {
      const response = await fetch(path, { credentials: "same-origin" });
      if (isHtml(response)) {
        await cache.put(path, response);
        await cachePageAssets(cache, [path]);
      }
    } catch { /* Saved details are fetched again when this device next has a connection. */ }
  }
}

self.addEventListener("message", (event) => {
  const data = event.data;
  if (data?.type === "CLEAR") {
    // Delete everything, then rebuild only the empty route shells so offline navigation keeps working.
    event.waitUntil(serial(async () => {
      await deleteSiteCaches(null);
      try { await precache(); } catch { /* Offline: shells come back with the next install or visit. */ }
    }));
    return;
  }
  // PRECACHE_SAVED_QUESTS is the message name used by the previous page version.
  if ((data?.type === "SYNC_SAVED_QUESTS" || data?.type === "PRECACHE_SAVED_QUESTS") && Array.isArray(data.ids)) {
    const ids = [...new Set(data.ids.filter((id) => typeof id === "string" && QUEST_ID.test(id)))];
    event.waitUntil(serial(() => syncSavedQuests(ids, data.type === "PRECACHE_SAVED_QUESTS" || data.refresh === true)));
  }
});

async function navigate(event, url) {
  const path = url.pathname;
  const isShell = SHELLS.includes(path);
  const isQuest = QUEST_PATH.test(path);
  try {
    const response = await fetch(event.request);
    // Network first; keep the stored copy of a shell (or of an already saved quest) up to date.
    if (!url.search && (isShell || isQuest) && isHtml(response)) {
      const copy = response.clone();
      event.waitUntil(serial(async () => {
        const cache = await caches.open(VERSION);
        if (isQuest && !(await cache.match(path))) return; // visited but not saved: not stored
        await cache.put(path, copy);
        await cachePageAssets(cache, [path]);
      }));
    }
    return response;
  } catch {
    const cache = await caches.open(VERSION);
    // A query string is read by the page in the browser, so the stored shell for the same path still applies.
    const stored = isShell || isQuest ? await cache.match(path) : undefined;
    return stored || await cache.match(OFFLINE_PAGE) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || request.headers.has("authorization")) return;
  if (request.mode === "navigate") {
    event.respondWith(navigate(event, url));
    return;
  }
  if (url.search) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || ARCADE_ART.includes(url.pathname)) {
    event.respondWith(caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) event.waitUntil(cache.put(request, response.clone()));
      return response;
    }));
  }
});
