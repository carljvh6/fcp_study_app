/*
 * FCP Study Buddy service worker: lets the installed app open without a network.
 *
 * - Pages (the app shell; the server never puts your data in them, it's loaded in the browser):
 *   network first, falling back to the copy saved on the last visit.
 * - Next's hashed build files (/_next/static/), icons, and the PDF.js, SQLite and text-reading
 *   files: cache first (their URLs change when their contents do).
 * - Never cached here: the app's API routes, React Server Component requests, and anything on
 *   another origin (Firebase Auth, Firestore, Storage: book PDFs, the search index, guideline PDFs,
 *   your files and podcast episodes have their own stores on the device (src/lib/offline/), and
 *   Firebase keeps its own offline cache).
 * - The Offline tab can ask it to save every tab again ({ type: "precache" } message, answered on
 *   the message's port).
 *
 * It also shows the pushes the server sends (src/lib/push/server.ts), and opens the app at what they're about.
 *
 * Bump VERSION to drop everything cached by an older worker.
 */
const VERSION = "v7";
const PAGES_CACHE = `pages-${VERSION}`;
const STATIC_CACHE = `static-${VERSION}`;
const STATIC_LIMIT = 400;

// Every tab of the app (src/lib/nav.ts). Saved at install, with the build files they load.
const PAGES = [
  "/topics",
  "/study",
  "/podcasts",
  "/textbooks",
  "/guidelines",
  "/library",
  "/add-resource",
  "/inbox",
  "/offline",
  "/ward",
  "/life",
];
const ASSETS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/favicon.ico",
  "/pdfjs/pdf.worker.min.mjs",
  "/sqlite-wasm/sqlite3.wasm",
];

const isStatic = (url) =>
  url.pathname.startsWith("/_next/static/") ||
  url.pathname.startsWith("/icons/") ||
  url.pathname.startsWith("/pdfjs/") ||
  url.pathname.startsWith("/sqlite-wasm/") ||
  url.pathname.startsWith("/ocr/") ||
  url.pathname.startsWith("/ocr-models/");

const neverCache = (request, url) =>
  request.method !== "GET" ||
  url.origin !== self.location.origin ||
  url.pathname.startsWith("/api/") ||
  url.pathname.startsWith("/dev/") ||
  url.pathname === "/sw.js" ||
  url.searchParams.has("_rsc") ||
  request.headers.get("RSC") === "1" ||
  request.headers.has("Next-Router-Prefetch");

/** The /_next/static/ files a page's HTML loads (scripts, styles, fonts). */
function buildFilesIn(html) {
  return [...new Set([...html.matchAll(/\/_next\/static\/[^"'\s)\\]+/g)].map((m) => m[0]))];
}

async function precache() {
  const pages = await caches.open(PAGES_CACHE);
  const statics = await caches.open(STATIC_CACHE);
  const files = new Set(ASSETS);
  await Promise.all(
    PAGES.map(async (path) => {
      const res = await fetch(path, { credentials: "same-origin", cache: "no-store" });
      if (!res.ok || res.redirected) return;
      for (const f of buildFilesIn(await res.clone().text())) files.add(f);
      await pages.put(path, res);
    }),
  );
  await Promise.all(
    [...files].map((f) =>
      statics.match(f).then((hit) => hit || statics.add(f).catch(() => undefined)),
    ),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== PAGES_CACHE && k !== STATIC_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - STATIC_LIMIT)).map((k) => cache.delete(k)));
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === "basic") {
    await cache.put(request, res.clone());
    trim(cache);
  }
  return res;
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGES_CACHE);
  try {
    const res = await fetch(request);
    if (res.ok && res.type === "basic" && !res.redirected && (res.headers.get("Content-Type") || "").includes("text/html")) {
      await cache.put(request, res.clone());
      // Also save the build files this version of the page needs, for opening it offline later.
      const statics = await caches.open(STATIC_CACHE);
      res
        .clone()
        .text()
        .then((html) => Promise.all(buildFilesIn(html).map((f) => statics.match(f).then((hit) => hit || statics.add(f)))))
        .catch(() => undefined);
    }
    return res;
  } catch (err) {
    // Offline: this page as last seen, or the same tab without its query (?book=…&page=…).
    const hit = (await cache.match(request)) || (await cache.match(request, { ignoreSearch: true }));
    if (hit) return hit;
    const fallback = await cache.match(PAGES[0]);
    if (fallback) return fallback;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (neverCache(request, url)) return;
  if (request.mode === "navigate") event.respondWith(networkFirstPage(request));
  else if (isStatic(url)) event.respondWith(cacheFirst(request));
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "precache") return;
  const port = event.ports[0];
  event.waitUntil(
    precache().then(
      () => port?.postMessage({ ok: true }),
      (err) => port?.postMessage({ ok: false, error: String(err) }),
    ),
  );
});

self.addEventListener("push", (event) => {
  let push = {};
  try {
    push = event.data.json();
  } catch {
    // Not one of ours. Browsers still expect a notification for every push.
  }
  event.waitUntil(
    self.registration.showNotification(push.title || "FCP Study Buddy", {
      body: push.body || "",
      icon: "/icons/icon-192.png",
      data: { url: push.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then(async (open) => {
      const app = open.find((c) => c.focused) || open[0];
      if (!app) return self.clients.openWindow(url);
      await app.focus();
      return app.navigate(url).catch(() => self.clients.openWindow(url));
    }),
  );
});
