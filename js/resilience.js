(function () {
  "use strict";

  const ERROR_LOG_KEY = "rk_runtime_errors_v1";
  const MAX_LOG_ITEMS = 12;

  function recordRuntimeError(kind, message, source) {
    try {
      const existing = safeGetJson(ERROR_LOG_KEY, []);
      const list = Array.isArray(existing) ? existing : [];
      list.unshift({
        ts: Date.now(),
        kind: String(kind || "error"),
        message: String(message || "").slice(0, 240),
        source: String(source || "").slice(0, 120)
      });
      safeSetJson(ERROR_LOG_KEY, list.slice(0, MAX_LOG_ITEMS));
    } catch (e) {}
  }

  function safeGetItem(key, fallback = null) {
    try {
      const val = window.localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function safeGetJson(key, fallback = null) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      // Corrupt JSON self-healing: back up corrupt string under a separate key instead of crashing
      try {
        const raw = window.localStorage.getItem(key);
        if (raw && key !== ERROR_LOG_KEY) {
          window.localStorage.setItem(`${key}_corrupt_backup`, raw.slice(0, 2000));
          window.localStorage.removeItem(key);
        }
      } catch (inner) {}
      return fallback;
    }
  }

  function safeSetItem(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (e) {
      // QuotaExceededError recovery: clear non-essential runtime error/corrupt caches and retry once
      try {
        window.localStorage.removeItem(ERROR_LOG_KEY);
        Object.keys(window.localStorage).forEach((k) => {
          if (k.endsWith("_corrupt_backup")) window.localStorage.removeItem(k);
        });
        window.localStorage.setItem(key, value);
        return true;
      } catch (retryErr) {
        return false;
      }
    }
  }

  function safeSetJson(key, obj) {
    try {
      return safeSetItem(key, JSON.stringify(obj));
    } catch (e) {
      return false;
    }
  }

  // Global uncaught error & unhandled rejection guards (prevent silent freeze / white screen)
  window.addEventListener("error", (event) => {
    if (!event) return;
    recordRuntimeError("error", event.message || "Bilinmeyen hata", event.filename || "");
  });

  window.addEventListener("unhandledrejection", (event) => {
    if (!event) return;
    const reason = event.reason;
    const msg = reason && reason.message ? reason.message : String(reason || "Promise reddedildi");
    recordRuntimeError("unhandledrejection", msg, "");
  });

  window.RK_RESILIENCE = {
    safeGetItem,
    safeGetJson,
    safeSetItem,
    safeSetJson,
    recordRuntimeError,
    getErrorLogs: () => safeGetJson(ERROR_LOG_KEY, [])
  };
})();
