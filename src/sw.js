// Service worker template. vite.config.ts fills in the two placeholders and
// writes dist/sw.js: VERSION is a hash of the files below, so changing a model
// or icon replaces the cache.
const VERSION = "__VERSION__";
const FILES = __FILES__;
// Fetched at install time. Everything else in FILES (the people and street
// models) is cached the first time the app actually uses it, so installing
// does not download megabytes that then compete with the world loading.
const PRECACHE = __PRECACHE__;

// Other apps can share this origin on GitHub Pages, so only touch our own caches.
const PREFIX = "sbi-metaverse-";
const CACHE = PREFIX + VERSION;
const BASE = new URL(self.registration.scope);
const PAGE = BASE.href;
// The AI worker is large and optional, so it is kept only once it has been used.
const AI_WORKER = new URL("ai/eva-worker.js", BASE).href;
// Speech is generated dynamically by the device voice, so there is no voice cache to keep.
const cacheable = new Set(FILES.map((file) => new URL(file, BASE).href));

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.add(PAGE);
    // Best effort: a file that fails here is cached the next time it is used.
    await Promise.allSettled(PRECACHE.map((file) => cache.add(new URL(file, BASE).href)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function save(key, response, name = CACHE) {
  if (response.status !== 200) return;
  const copy = response.clone();
  await (await caches.open(name)).put(key, copy).catch(() => undefined);
}

// Network first, so a new release shows up on the next online launch.
async function page(event) {
  try {
    // no-cache: always revalidate the shell, so a new release is never held
    // back by a stale HTTP-cache entry (Pages allows 10 minutes of it).
    const response = await fetch(event.request, { cache: "no-cache" });
    event.waitUntil(save(PAGE, response.clone()));
    return response;
  } catch (error) {
    const cached = await (await caches.open(CACHE)).match(PAGE);
    if (cached) return cached;
    throw error;
  }
}

// Network first as well: it is updated together with the page.
async function worker(event) {
  try {
    const response = await fetch(event.request, { cache: "no-cache" });
    event.waitUntil(save(AI_WORKER, response.clone()));
    return response;
  } catch (error) {
    const cached = await (await caches.open(CACHE)).match(AI_WORKER);
    if (cached) return cached;
    throw error;
  }
}

async function file(event) {
  const cached = await (await caches.open(CACHE)).match(event.request.url);
  if (cached) return cached;
  const response = await fetch(event.request);
  event.waitUntil(save(event.request.url, response.clone()));
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (request.mode === "navigate" && url.origin + url.pathname === PAGE) event.respondWith(page(event));
  else if (request.url === AI_WORKER) event.respondWith(worker(event));
  else if (cacheable.has(request.url)) event.respondWith(file(event));
});
