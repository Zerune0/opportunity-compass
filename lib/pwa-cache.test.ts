import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { cacheableQuestIds, clearOfflineCaches, offlineQuestIds, isOfflineCacheName, sanitizeWorkerVersion, serviceWorkerUrl, syncSavedQuestCache } from "./pwa-cache";

const ORIGIN = "https://compass.test";

/** Minimal in-memory Cache Storage keyed by pathname+search (enough for public/sw.js). */
class FakeCache {
  entries = new Map<string, Response>();
  private key(request: RequestInfo | URL) {
    const url = new URL(typeof request === "string" ? request : request instanceof URL ? request.href : request.url, ORIGIN);
    return url.pathname + url.search;
  }
  async match(request: RequestInfo | URL) { return this.entries.get(this.key(request))?.clone(); }
  async put(request: RequestInfo | URL, response: Response) { this.entries.set(this.key(request), response); }
  async delete(request: RequestInfo | URL) { return this.entries.delete(this.key(request)); }
  async keys() { return [...this.entries.keys()].map((path) => new Request(ORIGIN + path)); }
  async addAll(paths: string[]) {
    for (const path of paths) {
      const response = await fakeFetch(path);
      if (!response.ok) throw new Error(`addAll ${path}`);
      await this.put(path, response);
    }
  }
}
class FakeCacheStorage {
  stores = new Map<string, FakeCache>();
  async open(name: string) { if (!this.stores.has(name)) this.stores.set(name, new FakeCache()); return this.stores.get(name)!; }
  async keys() { return [...this.stores.keys()]; }
  async delete(name: string) { return this.stores.delete(name); }
  async has(name: string) { return this.stores.has(name); }
  paths() { return [...this.stores.values()].flatMap((cache) => [...cache.entries.keys()]); }
}

let online = true;
async function fakeFetch(input: RequestInfo | URL | { url: string }): Promise<Response> {
  if (!online) throw new TypeError("offline");
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, ORIGIN);
  if (url.pathname.startsWith("/_next/static/")) return new Response("asset", { headers: { "content-type": "text/javascript" } });
  if (url.pathname.startsWith("/icons/")) return new Response("png", { headers: { "content-type": "image/png" } });
  if (url.pathname === "/manifest.webmanifest") return new Response("{}", { headers: { "content-type": "application/manifest+json" } });
  return new Response(`<html><script src="/_next/static/chunks/app.js"></script>${url.pathname}</html>`, { headers: { "content-type": "text/html; charset=utf-8" } });
}

type Listener = (event: Record<string, unknown>) => void;
function loadWorker(version: string) {
  const listeners: Record<string, Listener> = {};
  const caches = new FakeCacheStorage();
  const self = {
    location: new URL(`${ORIGIN}/sw.js?v=${version}`),
    addEventListener: (type: string, fn: Listener) => { listeners[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  vm.runInNewContext(readFileSync(fileURLToPath(new URL("../public/sw.js", import.meta.url)), "utf8"), {
    self, caches, fetch: fakeFetch, URL, Response, Request, Promise, Set, Array,
  });
  async function dispatch(type: string, extra: Record<string, unknown> = {}) {
    const pending: Promise<unknown>[] = [];
    let responded: Promise<Response> | undefined;
    listeners[type]({ ...extra, waitUntil: (p: Promise<unknown>) => pending.push(p), respondWith: (p: Promise<Response>) => { responded = p; } });
    const response = responded ? await responded : undefined;
    // waitUntil may be called while respondWith is still running.
    for (let i = 0; i < pending.length; i++) await pending[i];
    return response;
  }
  const navigate = (path: string) => dispatch("fetch", { request: { url: ORIGIN + path, method: "GET", mode: "navigate", headers: new Headers() } });
  return { caches, dispatch, navigate, message: (data: unknown) => dispatch("message", { data }) };
}

describe("public/sw.js", () => {
  it("caches shells under a per-deploy name and deletes other deploys' caches on activate", async () => {
    online = true;
    const worker = loadWorker("build-2");
    await worker.caches.open("opportunity-compass-shell-v1");
    await worker.caches.open("opportunity-compass-build-1");
    await worker.caches.open("someone-else");
    await worker.dispatch("install");
    await worker.dispatch("activate");
    expect(await worker.caches.keys()).toEqual(["someone-else", "opportunity-compass-build-2"]);
    const paths = worker.caches.paths();
    for (const path of ["/", "/quests", "/map", "/passport", "/journal", "/data", "/offline.html", "/_next/static/chunks/app.js"]) expect(paths).toContain(path);
  });

  it("keeps only saved quest pages, removes unsaved ones, and never stores visited unsaved quests or other pages", async () => {
    online = true;
    const worker = loadWorker("v1");
    await worker.dispatch("install");
    await worker.message({ type: "SYNC_SAVED_QUESTS", ids: ["saved-a", "saved-b", "../bad"] });
    await worker.navigate("/quests/visited-only");
    await worker.navigate("/account");
    await worker.navigate("/data?import=1");
    await worker.navigate("/admin/intake");
    let quests = worker.caches.paths().filter((p) => p.startsWith("/quests/"));
    expect(quests.sort()).toEqual(["/quests/saved-a", "/quests/saved-b"]);
    expect(worker.caches.paths().some((p) => p.includes("?") || p === "/account" || p.startsWith("/admin"))).toBe(false);

    await worker.message({ type: "SYNC_SAVED_QUESTS", ids: ["saved-b"] });
    quests = worker.caches.paths().filter((p) => p.startsWith("/quests/"));
    expect(quests).toEqual(["/quests/saved-b"]);
  });

  it("CLEAR removes saved quest pages and rebuilds only the shells", async () => {
    online = true;
    const worker = loadWorker("v1");
    await worker.dispatch("install");
    await worker.message({ type: "SYNC_SAVED_QUESTS", ids: ["saved-a"] });
    await worker.message({ type: "CLEAR" });
    const paths = worker.caches.paths();
    expect(paths.some((p) => p.startsWith("/quests/"))).toBe(false);
    expect(paths).toContain("/passport");
  });

  it("offline: stored pages load from cache, anything else gets the offline page", async () => {
    online = true;
    const worker = loadWorker("v1");
    await worker.dispatch("install");
    await worker.message({ type: "SYNC_SAVED_QUESTS", ids: ["saved-a"] });
    online = false;
    expect(await (await worker.navigate("/quests/saved-a"))!.text()).toContain("/quests/saved-a");
    expect(await (await worker.navigate("/map?opp=x"))!.text()).toContain("/map");
    expect(await (await worker.navigate("/connect"))!.text()).toContain("/offline.html");
    expect(await (await worker.navigate("/quests/not-saved"))!.text()).toContain("/offline.html");
    online = true;
  });
});

describe("lib/pwa-cache", () => {
  it("builds a safe, versioned worker URL", () => {
    expect(sanitizeWorkerVersion("dpl_Abc-123")).toBe("dpl_Abc-123");
    expect(sanitizeWorkerVersion("a/b?c=d")).toBe("abcd");
    expect(sanitizeWorkerVersion("")).toBe("unversioned");
    expect(sanitizeWorkerVersion(undefined)).toBe("unversioned");
    expect(serviceWorkerUrl("x".repeat(100))).toBe(`/sw.js?v=${"x".repeat(64)}`);
  });

  it("recognises only this site's cache names and quest ids", () => {
    expect(isOfflineCacheName("opportunity-compass-shell-v1")).toBe(true);
    expect(isOfflineCacheName("other-app")).toBe(false);
    expect(cacheableQuestIds(["a", "a", "../x", 3, "b_c-1"])).toEqual(["a", "b_c-1"]);
    expect(offlineQuestIds(["saved", "both"], ["both", "journal"])).toEqual(["saved", "both", "journal"]);
    expect(offlineQuestIds()).toEqual([]); // no browser storage in Node
  });

  it("clearOfflineCaches deletes this site's caches before telling every worker to CLEAR", async () => {
    const log: string[] = [];
    const cacheStorage = {
      keys: async () => ["opportunity-compass-v1", "opportunity-compass-shell-v1", "unrelated"],
      delete: async (name: string) => { log.push(`delete ${name}`); return true; },
    };
    const worker = { postMessage: (m: unknown) => log.push(`post ${JSON.stringify(m)}`) };
    await clearOfflineCaches({ caches: cacheStorage, serviceWorker: { controller: worker, getRegistration: async () => ({ active: worker }) } });
    expect(log).toEqual(["delete opportunity-compass-v1", "delete opportunity-compass-shell-v1", 'post {"type":"CLEAR"}']);
  });

  it("clearOfflineCaches never throws without Cache Storage or a worker", async () => {
    await expect(clearOfflineCaches({ caches: null, serviceWorker: null })).resolves.toBeUndefined();
    await expect(clearOfflineCaches({ caches: { keys: async () => { throw new Error("blocked"); }, delete: async () => true }, serviceWorker: { getRegistration: async () => { throw new Error("x"); } } })).resolves.toBeUndefined();
  });

  it("syncSavedQuestCache sends the filtered saved list", async () => {
    const sent: unknown[] = [];
    await syncSavedQuestCache(["a", "bad id"], { refresh: true }, { serviceWorker: { getRegistration: async () => ({ active: { postMessage: (m) => sent.push(m) } }) } });
    expect(sent).toEqual([{ type: "SYNC_SAVED_QUESTS", ids: ["a"], refresh: true }]);
  });
});
