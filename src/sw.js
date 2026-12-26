// Service worker template. vite.config.ts fills in the placeholders and
// writes dist/sw.js. Two caches, deliberately separate:
// - shell-<VERSION>: the index page plus install-time essentials. VERSION
//   hashes the built code, so a code-only release replaces just the shell.
// - assets-<ASSET_VERSION>: models, fonts, icons, art, audio and the draco
//   decoder. ASSET_VERSION hashes only those files, so shipping new code
//   keeps the ~35 MB asset cache on the device instead of wiping it with
//   the shell (the old single versioned cache re-downloaded everything on
//   every release).
const VERSION = "__VERSION__";
const ASSET_VERSION = "__ASSET_VERSION__";
const FILES = __FILES__;
// Fetched at install time. Everything else in FILES (the people, street,
// luxury and boat models) is cached the first time the app actually uses
// it, so installing does not download megabytes that then compete with
// the world loading.
const PRECACHE = __PRECACHE__;

// Other apps can share this origin on GitHub Pages, so only touch our own caches.
const PREFIX = "sbi-metaverse-";
const CACHE = PREFIX + "shell-" + VERSION;
const ASSETS = PREFIX + "assets-" + ASSET_VERSION;
const BASE = new URL(self.registration.scope);
const PAGE = BASE.href;
// The AI worker is large and optional, so it is kept only once it has been used.
const AI_WORKER = new URL("ai/eva-worker.js", BASE).href;
// Speech is generated dynamically by the device voice, so there is no voice cache to keep.
const cacheable = new Set(FILES.map((file) => new URL(file, BASE).href));
// Same-origin static files beyond the build-time list (decoder parts,
// future assets) are kept the same way: cached on first use, then served
// from the device cache with a background refresh.
const STATIC = /\.(?:glb|gltf|bin|png|jpe?g|webp|svg|ico|woff2?|wasm|mp3|ogg|wav|json|js|css)$/;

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
    await Promise.all(
      keys
        .filter((key) => key.startsWith(PREFIX) && key !== CACHE && key !== ASSETS)
        .map((key) => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

async function save(key, response, name = CACHE) {
  if (response.status !== 200) return;
  const copy = response.clone();
  await (await caches.open(name)).put(key, copy).catch(() => undefined);
}

async function matchAsset(url) {
  const kept = await (await caches.open(ASSETS)).match(url);
  return kept || (await (await caches.open(CACHE)).match(url));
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

// Stale-while-revalidate: the kept worker serves instantly (it is ~6 MB),
// and the background revalidation refreshes it for the next launch. The
// shell cache is versioned, so a new release fetches it fresh regardless.
async function worker(event) {
  const cached = await (await caches.open(CACHE)).match(AI_WORKER);
  const network = (async () => {
    const response = await fetch(event.request, { cache: "no-cache" });
    event.waitUntil(save(AI_WORKER, response.clone()));
    return response;
  })();
  if (cached) {
    network.catch(() => undefined);
    return cached;
  }
  return network;
}

// Serve from the device cache instantly; refresh the kept copy in the
// background so a changed asset is picked up by the next visit.
async function file(event) {
  const url = event.request.url;
  const cached = await matchAsset(url);
  if (cached) {
    event.waitUntil((async () => {
      try {
        const response = await fetch(event.request);
        await save(url, response, ASSETS);
      } catch {
        // Offline: the kept copy already served this load.
      }
    })());
    return cached;
  }
  const response = await fetch(event.request);
  event.waitUntil(save(url, response.clone(), ASSETS));
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (request.mode === "navigate" && url.origin + url.pathname === PAGE) event.respondWith(page(event));
  else if (request.url === AI_WORKER) event.respondWith(worker(event));
  else if (cacheable.has(request.url)) event.respondWith(file(event));
  else if (url.origin === BASE.origin && STATIC.test(url.pathname)) event.respondWith(file(event));
});
