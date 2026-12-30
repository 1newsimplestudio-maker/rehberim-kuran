const CACHE_NAME = "rehberim-kuran-v96";
const PRESERVED_CACHES = ["rehberim-kuran-audio-v1"];
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./privacy.html",
  "./styles.css?v=96",
  "./js/resilience.js?v=96",
  "./js/calendar-data.js?v=96",
  "./js/zikir-data.js?v=96",
  "./js/offline-audio.js?v=96",
  "./app.js?v=96",
  "./quran_data.js?v=96",
  "./hadis_data.js?v=96",
  "./manifest.json?v=96",
  "./favicon.png?v=39",
  "./favicon.ico?v=39",
  "./apple-touch-icon.png?v=39",
  "./icon-192.png?v=39",
  "./icon-512.png?v=39",
  "./logo.png",
  "./logo.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(CORE_ASSETS).catch(() =>
        Promise.all(
          CORE_ASSETS.map((asset) =>
            cache.add(asset).catch(() => {})
          )
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith("rehberim-kuran-") && key !== CACHE_NAME && !PRESERVED_CACHES.includes(key))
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

  // Never intercept Digital Asset Links (/.well-known/), audio media, or HTTP Range requests
  if (
    url.pathname.startsWith("/.well-known/") ||
    req.headers.has("range") ||
    url.origin === "https://cdn.jsdelivr.net" ||
    /\.(mp3|wav|ogg|m4a|aac)$/i.test(url.pathname)
  ) {
    return;
  }

  // API endpoints & Google OAuth/Drive APIs: never cache, pass through gracefully
  if (
    url.pathname.startsWith("/api/") ||
    url.origin === "https://accounts.google.com" ||
    url.origin === "https://www.googleapis.com"
  ) {
    event.respondWith(
      fetch(req, { cache: "no-store" }).catch(
        () => new Response("", { status: 503, statusText: "Offline" })
      )
    );
    return;
  }

  // version.json: always network when online, silent empty JSON when offline
  if (url.pathname.endsWith("/version.json") || url.pathname === "/version.json") {
    event.respondWith(
      fetch(req, { cache: "no-store" }).catch(
        () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })
      )
    );
    return;
  }

  // Google Fonts: cache-first with background refresh, graceful system-font fallback offline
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
          .catch(() => {
            if (cached) return cached;
            if (url.origin === "https://fonts.googleapis.com") {
              return new Response("", { status: 200, headers: { "Content-Type": "text/css" } });
            }
            return new Response("", { status: 204 });
          });
        return cached || net;
      })
    );
    return;
  }

  // Same-origin app shell & Quran/Hadith data: network-first, 100% seamless offline fallback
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
        .catch(async () => {
          if (req.mode === "navigate") {
            const navCached =
              (await caches.match("./index.html")) ||
              (await caches.match("./")) ||
              (await caches.match(req, { ignoreSearch: true }));
            if (navCached) return navCached;
          }
          const exact = await caches.match(req);
          if (exact) return exact;
          const loose = await caches.match(req, { ignoreSearch: true });
          if (loose) return loose;
          return new Response("", { status: 503, statusText: "Offline" });
        })
    );
  }
});

// ==================== WEB PUSH NOTIFICATIONS ====================
self.addEventListener("push", (event) => {
  let data = {
    title: "Rehber Kur'an",
    body: "Günün âyetini okumak için dokunun.",
    url: "./",
    tag: "rehberim-kuran-daily"
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        data = Object.assign(data, parsed);
      }
    } catch (e) {
      try {
        data.body = event.data.text();
      } catch (err) {}
    }
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "./icon-192.png",
      badge: "./icon-192.png",
      tag: data.tag || "rehberim-kuran-daily",
      renotify: true,
      data: { url: data.url || "./" }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "./";
  const fullUrl = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          return client.navigate(fullUrl).then(() => client.focus()).catch(() => client.focus());
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(fullUrl);
      }
    })
  );
});
