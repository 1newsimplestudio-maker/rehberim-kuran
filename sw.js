const CACHE_NAME = "rehberim-kuran-v33";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=33",
  "./app.js?v=33",
  "./quran_data.js?v=33",
  "./manifest.json?v=33",
  "./logo.svg?v=8",
  "./favicon.png?v=8",
  "./favicon.ico?v=8",
  "./apple-touch-icon.png?v=8",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith("rehberim-kuran-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Never cache version.json so auto-update checks are always live
  if (url.pathname.endsWith("/version.json") || url.pathname === "/version.json") {
    event.respondWith(fetch(req, { cache: "no-store" }));
    return;
  }

  // Google Fonts: cache-first with background refresh for offline typography
  if (url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com") {
    event.respondWith(
      caches.match(req).then((cached) => {
        const net = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || net;
      })
    );
    return;
  }

  // Same-origin app shell & Quran data: network-first, seamless offline fallback
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((exact) => {
            if (exact) return exact;
            return caches.match(req, { ignoreSearch: true }).then((loose) => {
              if (loose) return loose;
              if (req.mode === "navigate") return caches.match("./index.html");
              return undefined;
            });
          })
        )
    );
  }
});
