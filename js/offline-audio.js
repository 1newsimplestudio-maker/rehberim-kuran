(function () {
  "use strict";

  const AUDIO_CACHE_NAME = "rehberim-kuran-audio-v1";
  const META_KEY = "rk_downloaded_audio_surahs_v1";
  let activeBlobUrl = null;
  const inFlightDownloads = new Map(); // surahId -> { cancel: fn }

  function isSupported() {
    return typeof window !== "undefined" && "caches" in window && typeof fetch === "function";
  }

  function loadDownloadedMap() {
    if (window.RK_RESILIENCE) {
      const m = window.RK_RESILIENCE.safeGetJson(META_KEY, {});
      return m && typeof m === "object" && !Array.isArray(m) ? m : {};
    }
    try {
      return JSON.parse(localStorage.getItem(META_KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }

  function saveDownloadedMap(map) {
    if (window.RK_RESILIENCE) {
      window.RK_RESILIENCE.safeSetJson(META_KEY, map);
    } else {
      try {
        localStorage.setItem(META_KEY, JSON.stringify(map));
      } catch (e) {}
    }
  }

  function isSurahDownloaded(surahId) {
    const map = loadDownloadedMap();
    return !!map[String(surahId)];
  }

  function getDownloadedSurahIds() {
    const map = loadDownloadedMap();
    return Object.keys(map)
      .filter((k) => map[k])
      .map(Number)
      .filter((n) => n >= 1 && n <= 114)
      .sort((a, b) => a - b);
  }

  function isDownloading(surahId) {
    return inFlightDownloads.has(Number(surahId));
  }

  function cancelDownload(surahId) {
    const entry = inFlightDownloads.get(Number(surahId));
    if (entry && typeof entry.cancel === "function") {
      entry.cancel();
    }
  }

  async function downloadSurahAudio(surah, getVerseAudioUrl, onProgress) {
    if (!isSupported() || !surah || !Array.isArray(surah.verses)) {
      return { ok: false, reason: "unsupported" };
    }
    const sid = Number(surah.id);
    if (inFlightDownloads.has(sid)) {
      return { ok: false, reason: "in-progress" };
    }

    let cancelled = false;
    inFlightDownloads.set(sid, { cancel: () => { cancelled = true; } });

    const urls = surah.verses
      .map((_, idx) => getVerseAudioUrl(sid, idx))
      .filter(Boolean);
    const total = urls.length;
    if (total === 0) {
      inFlightDownloads.delete(sid);
      return { ok: false, reason: "empty" };
    }

    let done = 0;
    let failed = 0;
    const savedUrls = [];

    try {
      const cache = await caches.open(AUDIO_CACHE_NAME);
      const BATCH = 4;

      for (let i = 0; i < urls.length; i += BATCH) {
        if (cancelled) {
          inFlightDownloads.delete(sid);
          return { ok: false, reason: "cancelled" };
        }
        const batch = urls.slice(i, i + BATCH);
        await Promise.all(
          batch.map(async (url) => {
            if (cancelled) return;
            try {
              const existing = await cache.match(url);
              if (existing && existing.ok) {
                done++;
                savedUrls.push(url);
                if (typeof onProgress === "function") onProgress(done, total);
                return;
              }
              const res = await fetch(url, { mode: "cors" });
              if (!res || !res.ok) throw new Error("HTTP " + (res ? res.status : "ERR"));
              await cache.put(url, res.clone());
              done++;
              savedUrls.push(url);
            } catch (e) {
              failed++;
            }
            if (typeof onProgress === "function") onProgress(done, total);
          })
        );
      }

      if (cancelled) {
        inFlightDownloads.delete(sid);
        return { ok: false, reason: "cancelled" };
      }

      if (failed > 0 || done < total) {
        inFlightDownloads.delete(sid);
        return { ok: false, reason: "network", done, total, failed };
      }

      const map = loadDownloadedMap();
      map[String(sid)] = {
        surahId: sid,
        surahName: surah.name || "",
        verseCount: total,
        urls: savedUrls,
        downloadedAt: Date.now()
      };
      saveDownloadedMap(map);
      inFlightDownloads.delete(sid);
      return { ok: true, done, total };
    } catch (e) {
      inFlightDownloads.delete(sid);
      return { ok: false, reason: "error" };
    }
  }

  async function removeSurahAudio(surahId) {
    const sid = String(surahId);
    const map = loadDownloadedMap();
    const record = map[sid];
    if (isSupported()) {
      try {
        const cache = await caches.open(AUDIO_CACHE_NAME);
        if (record && Array.isArray(record.urls)) {
          await Promise.all(record.urls.map((u) => cache.delete(u).catch(() => {})));
        } else {
          const pad = String(surahId).padStart(3, "0");
          const keys = await cache.keys();
          await Promise.all(
            keys
              .filter((req) => req.url.includes(`/${pad}/`))
              .map((req) => cache.delete(req).catch(() => {}))
          );
        }
      } catch (e) {}
    }
    delete map[sid];
    saveDownloadedMap(map);
    return true;
  }

  async function clearAllDownloadedAudio() {
    if (isSupported()) {
      try {
        await caches.delete(AUDIO_CACHE_NAME);
      } catch (e) {}
    }
    saveDownloadedMap({});
    return true;
  }

  async function resolveAudioSource(remoteUrl) {
    if (activeBlobUrl) {
      try { URL.revokeObjectURL(activeBlobUrl); } catch (e) {}
      activeBlobUrl = null;
    }
    if (!isSupported() || !remoteUrl) {
      return { src: remoteUrl, fromCache: false };
    }
    try {
      const cache = await caches.open(AUDIO_CACHE_NAME);
      const cached = await cache.match(remoteUrl);
      if (cached && cached.ok) {
        const blob = await cached.blob();
        activeBlobUrl = URL.createObjectURL(blob);
        return { src: activeBlobUrl, fromCache: true };
      }
    } catch (e) {}
    return { src: remoteUrl, fromCache: false };
  }

  window.RK_OFFLINE_AUDIO = {
    AUDIO_CACHE_NAME,
    isSupported,
    isSurahDownloaded,
    getDownloadedSurahIds,
    isDownloading,
    cancelDownload,
    downloadSurahAudio,
    removeSurahAudio,
    clearAllDownloadedAudio,
    resolveAudioSource
  };
})();
