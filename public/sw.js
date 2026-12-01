const VERSION = "opportunity-compass-shell-v1";
const PRECACHE = ["/", "/quests", "/map", "/passport", "/journal", "/manifest.webmanifest", "/icons/compass-192.png", "/icons/compass-512.png"];
const PRIVATE_PATH = /^\/(?:passport|journal|map)(?:\/|$)/;

async function cachePageAssets(cache, paths) {
    const assets = new Set();
    for (const path of paths) {
      const response = await cache.match(path);
      if (!response) continue;
      const html = await response.text();
      for (const match of html.matchAll(/(?:src|href)=["']([^"']*\/_next\/static\/[^"']+)["']/g)) {
        const url = new URL(match[1], self.location.origin);
        if (url.origin === self.location.origin) assets.add(url.href);
      }
    }
    await Promise.all([...assets].map(async (assetUrl) => {
      try {
        const response = await fetch(assetUrl);
        if (response.ok) await cache.put(assetUrl, response);
      } catch { /* A failed optional asset must not prevent the app shell installing. */ }
    }));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(PRECACHE);
    await cachePageAssets(cache, PRECACHE);
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("opportunity-compass-shell-") && key !== VERSION).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("message", (event) => {
  if (event.data?.type !== "PRECACHE_SAVED_QUESTS" || !Array.isArray(event.data.ids)) return;
  const ids = event.data.ids.filter((id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(id));
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.all(ids.map(async (id) => {
      const path = `/quests/${encodeURIComponent(id)}`;
      try {
        const response = await fetch(path, { credentials: "same-origin" });
        if (response.ok && response.headers.get("content-type")?.includes("text/html")) {
          await cache.put(path, response);
          await cachePageAssets(cache, [path]);
        }
      } catch { /* Saved details remain available when this device next has a connection. */ }
    }));
  })());
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || request.headers.has("authorization")) return;
  // Keep private page responses network-only. A previously precached, empty route shell
  // is used only as a navigation fallback; query strings are never stored or replayed.
  if (request.mode === "navigate" && PRIVATE_PATH.test(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(VERSION);
      return await cache.match(url.pathname) || await cache.match("/") || Response.error();
    }));
    return;
  }
  // Quest detail pages contain public catalog content, not student records. Keep the
  // last viewed detail locally so a saved opportunity can still open without a network.
  if (request.mode === "navigate" && /^\/quests\/[^/]+$/.test(url.pathname) && !url.search) {
    event.respondWith(fetch(request).then(async (response) => {
      if (response.ok) {
        const cache = await caches.open(VERSION);
        await cache.put(url.pathname, response.clone());
        await cachePageAssets(cache, [url.pathname]);
      }
      return response;
    }).catch(async () => {
      const cache = await caches.open(VERSION);
      return await cache.match(url.pathname) || await cache.match("/quests") || Response.error();
    }));
    return;
  }
  if (url.search) return;
  // Do not persist server responses containing browser-held student profiles, notes, routes or snapshots.
  if (PRIVATE_PATH.test(url.pathname)) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(VERSION);
      return await cache.match(url.pathname) || await cache.match("/") || Response.error();
    }));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) caches.open(VERSION).then((cache) => cache.put(request, response.clone()));
      return response;
    })));
  }
});
