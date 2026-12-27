const CACHE_NAME = "rehberim-kuran-v70";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=61",
  "./app.js?v=61",
  "./quran_data.js?v=61",
  "./hadis_data.js?v=61",
  "./manifest.json?v=61",
  "./favicon.png?v=39",
  "./favicon.ico?v=39",
  "./apple-touch-icon.png?v=39",
  "./icon-192.png?v=39",
  "./icon-512.png?v=39"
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

  // Never cache API endpoints or version.json
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.endsWith("/version.json") ||
    url.pathname === "/version.json"
  ) {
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
