/*
 * Lets a returning visitor start and reload Monotes without a network connection.
 *
 * Notes live in IndexedDB, so the app only needs its own code to open offline. This worker keeps
 * two caches per build, named after the version in its script URL (`/sw.js?v=<build>`):
 *
 * - The shell: the pages for `/`, `/new` and one note page, fetched without cookies. The server
 *   puts the signed-in session token into every page it renders for a signed-in request, so the
 *   worker never stores a page the browser asked for, only these anonymous copies. Each copy keeps
 *   the Content-Security-Policy it was served with, so its scripts still match its nonce. The
 *   fetches carry the shell header, so `/` comes back as the note list rather than the landing
 *   page a cookieless first visit gets.
 * - Static files: Next's hashed `/_next/static` files, the font and the icon.
 *
 * Navigations go to the network first. Only when that fails does a note route get the cached
 * shell. Everything else (`/api`, sign-in, Convex, other sites, RSC requests) never touches the
 * worker's caches.
 *
 * A new build installs, takes over at once and deletes the previous build's caches. The page shows
 * a "Reload to update" toast when that happens under an open tab.
 */

const VERSION = new URL(self.location.href).searchParams.get("v") || "dev";
const SHELL_CACHE = `monotes-shell-${VERSION}`;
const STATIC_CACHE = `monotes-static-${VERSION}`;
const CACHE_PREFIX = "monotes-";

// The one note page that stands in for every note. Any id gives the same page: the note itself
// is read from IndexedDB, and the page takes its id from the address bar.
const NOTE_SHELL = "/offlineApp";
const SHELL_PAGES = ["/", "/new", NOTE_SHELL];
// Tells the proxy (src/proxy.ts) that this cookieless request is for the app shell, not a first visit.
const SHELL_HEADER = "X-Monotes-Offline-Shell";
const PUBLIC_STATIC = ["/fonts/sodium/CommitMono-Regular.woff2", "/favicon.ico"];

const SLUG = /^\/[0-9A-Za-z]{10}$/;

/* The cached page a navigation to this path falls back to offline, or null for none. */
function shellFor(pathname) {
  if (pathname === "/" || pathname === "/new") return pathname;
  if (SLUG.test(pathname)) return NOTE_SHELL;
  return null;
}

/* Same-origin files that never change under a URL, or change only with a deploy. */
function isStatic(url) {
  return url.pathname.startsWith("/_next/static/") || PUBLIC_STATIC.includes(url.pathname);
}

/*
 * What the worker does with a request: "navigate" for a note route's page load, "static" for a
 * static file, or null to leave it to the browser untouched.
 */
function routeFor(request) {
  if (request.method !== "GET") return null;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return null;
  if (request.mode === "navigate") return shellFor(url.pathname) ? "navigate" : null;
  if (isStatic(url)) return "static";
  return null;
}

/* The static files a page references, read from its HTML and its RSC payload. */
function staticFilesIn(html) {
  const files = new Set();
  for (const match of html.matchAll(/(?:\/_next\/)?(static\/(?:chunks|css|media)\/[^"'\\\s)]+)/g)) {
    files.add(`/_next/${match[1]}`);
  }
  return [...files];
}

async function cacheMissing(cache, urls) {
  await Promise.all(
    urls.map(async (url) => {
      if (await cache.match(url)) return;
      try {
        const response = await fetch(url, { credentials: "omit" });
        if (response.ok) await cache.put(url, response);
      } catch {
        // A file that fails now is cached the next time the page loads it.
      }
    }),
  );
}

async function precache() {
  const shell = await caches.open(SHELL_CACHE);
  const statics = await caches.open(STATIC_CACHE);
  const files = new Set(PUBLIC_STATIC);
  for (const path of SHELL_PAGES) {
    // Without cookies, the server renders the signed-out page: no session token, no account.
    const response = await fetch(path, { credentials: "omit", cache: "no-store", headers: { [SHELL_HEADER]: "1" } });
    if (!response.ok || response.redirected) throw new Error(`Could not cache ${path}`);
    for (const file of staticFilesIn(await response.clone().text())) files.add(file);
    await shell.put(path, response);
  }
  await cacheMissing(statics, [...files]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && name !== SHELL_CACHE && name !== STATIC_CACHE)
          .map((name) => caches.delete(name)),
      );
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })(),
  );
});

async function navigate(event) {
  try {
    const preloaded = await event.preloadResponse;
    if (preloaded) return preloaded;
    return await fetch(event.request);
  } catch (error) {
    const shell = shellFor(new URL(event.request.url).pathname);
    const cached = shell && (await caches.match(shell, { cacheName: SHELL_CACHE }));
    if (cached) return cached;
    throw error;
  }
}

async function serveStatic(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const route = routeFor(event.request);
  if (route === "navigate") event.respondWith(navigate(event));
  else if (route === "static") event.respondWith(serveStatic(event.request));
});

// The page sends the static files it loaded before this worker controlled it, such as chunks
// loaded on first visit, so they are there offline too.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "cache-static" || !Array.isArray(event.data.urls)) return;
  const urls = event.data.urls
    .map((href) => {
      try {
        return new URL(href, self.location.origin);
      } catch {
        return null;
      }
    })
    .filter((url) => url && url.origin === self.location.origin && isStatic(url))
    .map((url) => url.pathname + url.search);
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cacheMissing(cache, urls)));
});
