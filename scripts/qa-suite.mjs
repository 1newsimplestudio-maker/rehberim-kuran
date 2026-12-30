#!/usr/bin/env node
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SITE_URL = process.env.QA_SITE_URL || "https://rehberkuran.pages.dev";
const CDN_BASE = "https://cdn.jsdelivr.net/gh/1newsimplestudio-maker/rehberim-kuran-audio@main";
const CDP_PORT = Number(process.env.QA_CDP_PORT || 9296);
const WAIT_FOR_LOCAL_VERSION = process.env.QA_WAIT_DEPLOY === "1";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser"
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error("Chrome/Chromium executable not found. Set CHROME_PATH env var.");
}

function assert(cond, msg) {
  if (!cond) throw new Error("QA ASSERTION FAILED: " + msg);
}

function runStaticChecks() {
  const jsFiles = [
    "app.js",
    "sw.js",
    "js/resilience.js",
    "js/calendar-data.js",
    "js/zikir-data.js",
    "js/offline-audio.js",
    "functions/api/push/_religious_days.js",
    "functions/api/push/send.js",
    "functions/api/push/subscribe.js"
  ];
  for (const f of jsFiles) {
    if (fs.existsSync(f)) {
      execFileSync(process.execPath, ["--check", f], { stdio: "pipe" });
    }
  }
  const versionObj = JSON.parse(fs.readFileSync("version.json", "utf8"));
  const manifestObj = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
  const assetLinksObj = JSON.parse(fs.readFileSync(".well-known/assetlinks.json", "utf8"));

  assert(!!versionObj.version, "version.json missing version");
  assert(manifestObj.id === "/" && manifestObj.prefer_related_applications === false, "manifest.json invalid fields");
  assert(Array.isArray(assetLinksObj) && assetLinksObj[0]?.target?.package_name === "com.rehberkuran.app", "assetlinks.json invalid");
  return { version: String(versionObj.version), jsChecked: jsFiles.length };
}

async function waitForDeploy(expectedVersion) {
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(`${SITE_URL}/version.json?cb=${Date.now()}`, { cache: "no-store" });
      const j = await r.json();
      if (String(j?.version) === String(expectedVersion)) {
        await sleep(3500);
        return true;
      }
    } catch {}
    await sleep(3000);
  }
  return false;
}

async function runHttpChecks() {
  const endpoints = [
    `${SITE_URL}/`,
    `${SITE_URL}/manifest.json`,
    `${SITE_URL}/privacy.html`,
    `${SITE_URL}/.well-known/assetlinks.json`
  ];
  for (const url of endpoints) {
    const res = await fetch(`${url}?cb=${Date.now()}`, { cache: "no-store" });
    assert(res.status === 200, `HTTP ${res.status} on ${url}`);
  }
  const al = await (await fetch(`${SITE_URL}/.well-known/assetlinks.json?cb=${Date.now()}`, { cache: "no-store" })).json();
  const fps = al?.[0]?.target?.sha256_cert_fingerprints || [];
  assert(fps.length >= 2, `Expected >=2 SHA-256 fingerprints in assetlinks.json, got ${fps.length}`);

  const audioHead = await fetch(`${CDN_BASE}/001/001.mp3`, { method: "HEAD" });
  assert(audioHead.status === 200, `CDN 001/001.mp3 status ${audioHead.status}`);
  const audioRange = await fetch(`${CDN_BASE}/001/001.mp3`, { headers: { Range: "bytes=0-1023" } });
  assert(audioRange.status === 206, `CDN Range status ${audioRange.status}`);

  return { endpointsOk: endpoints.length, fingerprints: fps.length, cdnOk: true, range206: true };
}

class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 1;
    this.pending = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener("open", res);
      this.ws.addEventListener("error", rej);
    });
    this.ws.addEventListener("message", (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { res, rej } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) rej(new Error(m.error.message));
        else res(m.result);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = this.id++;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || JSON.stringify(r.exceptionDetails));
    return r.result?.value;
  }
  close() { try { this.ws.close(); } catch {} }
}

async function runBrowserSuite(expectedVersion) {
  const chromePath = findChromeExecutable();
  const userDataDir = path.join(os.tmpdir(), `rk_qa_suite_${Date.now()}`);
  const chrome = spawn(chromePath, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--autoplay-policy=no-user-gesture-required",
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${userDataDir}`,
    "about:blank"
  ], { stdio: "ignore" });

  let cdp;
  try {
    let wsUrl = null;
    for (let i = 0; i < 30; i++) {
      try {
        const pages = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
        const page = pages.find((p) => p.type === "page");
        if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
      } catch {}
      await sleep(300);
    }
    assert(!!wsUrl, "Chrome CDP failed to start");

    cdp = new CDP(wsUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

    const jsErrors = [];
    const consoleErrors = [];
    cdp.ws.addEventListener("message", (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === "Runtime.exceptionThrown") {
        jsErrors.push(m.params?.exceptionDetails?.text || "RuntimeException");
      } else if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "error") {
        consoleErrors.push(m.params.args?.map((a) => a.value || a.description).join(" "));
      }
    });

    await cdp.send("Page.navigate", { url: `${SITE_URL}/?v=${expectedVersion}&cb=${Date.now()}` });
    await sleep(3500);

    // 1. Modules, Version, Lazy Hadis Loader & Resilience Check
    const boot = await cdp.eval(`(() => ({
      version: window.APP_BUILD_VERSION,
      hasResilience: !!window.RK_RESILIENCE,
      hasCalendarMod: !!window.RK_CALENDAR_DATA,
      hasZikirMod: !!window.RK_ZIKIR_DATA,
      hasOfflineAudioMod: !!window.RK_OFFLINE_AUDIO,
      surahCount: Array.isArray(window.QURAN_DATA) ? window.QURAN_DATA.length : 0,
      hadisCount: Array.isArray(window.HADIS_DATA) ? window.HADIS_DATA.length : 0
    }))()`);
    assert(boot.hasResilience && boot.hasCalendarMod && boot.hasZikirMod && boot.hasOfflineAudioMod, "Modular js/ files not loaded");
    assert(boot.surahCount === 114, `Expected 114 surahs, got ${boot.surahCount}`);
    assert(boot.hadisCount === 1372, `Expected 1372 lazy-loaded hadiths, got ${boot.hadisCount}`);

    // 2. Per-Surah Offline Audio Download (Fâtiha = 4 MP3 blocks) & Cache API verification
    await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll("#view-home .menu-card")).find(b => b.textContent.includes("Türkçe Kur'an"));
      btn?.click();
    })()`);
    await sleep(300);
    await cdp.eval(`document.querySelector("#surah-list-container .surah-row .surah-row-main")?.click();`);
    await sleep(400);
    await cdp.eval(`document.querySelector(".btn-surah-offline-audio")?.click();`);
    let offlineDownloaded = false;
    for (let i = 0; i < 20; i++) {
      await sleep(500);
      offlineDownloaded = await cdp.eval(`window.RK_OFFLINE_AUDIO.isSurahDownloaded(1)`);
      if (offlineDownloaded) break;
    }
    assert(offlineDownloaded, "Fatiha offline audio download did not complete");

    const offlineResolve = await cdp.eval(`(async () => {
      const url = "https://cdn.jsdelivr.net/gh/1newsimplestudio-maker/rehberim-kuran-audio@main/001/001.mp3";
      const r = await window.RK_OFFLINE_AUDIO.resolveAudioSource(url);
      return { fromCache: r.fromCache, isBlob: String(r.src || "").startsWith("blob:") };
    })()`);
    assert(offlineResolve.fromCache && offlineResolve.isBlob, "Offline audio did not resolve from Cache API blob");

    // 3. Test Key Screens (Hadis, Zikirmatik, Calendar, Achievements, Settings, Search)
    await cdp.eval(`document.querySelector(".brand-logo")?.click();`);
    await sleep(200);
    await cdp.eval(`document.getElementById("menu-hadis")?.click();`);
    await sleep(300);
    const hadisRendered = await cdp.eval(`document.querySelector(".view.active")?.id === "view-hadis" && !!document.querySelector(".hadis-card")`);
    assert(hadisRendered, "Hadis view failed to render");

    await cdp.eval(`document.querySelector(".brand-logo")?.click();`);
    await sleep(200);
    await cdp.eval(`document.getElementById("menu-calendar")?.click();`);
    await sleep(250);
    const calRendered = await cdp.eval(`document.querySelectorAll("#cal-events-list .cal-event-card").length >= 17`);
    assert(calRendered, "Calendar events failed to render");

    await cdp.eval(`document.querySelector(".brand-logo")?.click();`);
    await sleep(200);
    await cdp.eval(`document.getElementById("menu-zikirmatik")?.click();`);
    await sleep(250);
    const zikirRendered = await cdp.eval(`document.querySelectorAll("#zikir-list-container .zikir-list-item").length === 19`);
    assert(zikirRendered, "Zikirmatik 19 items failed to render");

    await cdp.eval(`document.getElementById("btn-settings")?.click();`);
    await sleep(200);
    const offlineSettingsDesc = await cdp.eval(`document.getElementById("settings-offline-audio-desc")?.textContent?.trim() || ""`);
    assert(offlineSettingsDesc.includes("1 sûre"), `Expected 1 downloaded surah in Settings, got: ${offlineSettingsDesc}`);

    await cdp.eval(`document.getElementById("btn-open-achievements")?.click();`);
    await sleep(200);
    assert(await cdp.eval(`document.querySelector(".view.active")?.id === "view-achievements"`), "Başarılar view failed");

    // 4. 3 Themes x 2 Viewports Horizontal Overflow Check across core screens
    const layoutChecks = [];
    for (const vp of [
      { label: "desktop_1280x800", width: 1280, height: 800, mobile: false },
      { label: "mobile_360x740", width: 360, height: 740, mobile: true }
    ]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
      await sleep(200);
      for (const theme of ["light", "dark", "sepia"]) {
        await cdp.eval(`document.getElementById("btn-settings")?.click();`);
        await sleep(150);
        await cdp.eval(`document.getElementById("btn-theme-${theme}")?.click();`);
        await sleep(100);
        for (const action of [
          () => cdp.eval(`document.querySelector(".brand-logo")?.click();`),
          () => cdp.eval(`document.getElementById("menu-zikirmatik")?.click();`),
          () => cdp.eval(`document.querySelector(".brand-logo")?.click(); document.getElementById("menu-calendar")?.click();`),
          () => cdp.eval(`document.getElementById("btn-settings")?.click(); document.getElementById("btn-open-achievements")?.click();`)
        ]) {
          await action();
          await sleep(140);
          const ov = await cdp.eval(`document.documentElement.scrollWidth > window.innerWidth + 1`);
          assert(!ov, `Horizontal overflow detected at ${vp.label} / ${theme}`);
        }
        layoutChecks.push({ viewport: vp.label, theme, overflow: false });
      }
    }

    // 5. Real Offline Reload & Offline Audio Cache Persistence
    await cdp.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await cdp.send("Page.reload", { ignoreCache: false });
    await sleep(2600);
    const offlineCheck = await cdp.eval(`(() => ({
      loadedOffline: !!document.getElementById("view-home"),
      surahsOffline: Array.isArray(window.QURAN_DATA) ? window.QURAN_DATA.length : 0,
      fatihaAudioStillCached: window.RK_OFFLINE_AUDIO?.isSurahDownloaded(1) || false
    }))()`);
    assert(offlineCheck.loadedOffline && offlineCheck.surahsOffline === 114 && offlineCheck.fatihaAudioStillCached, "Offline reload or cached audio failed");

    assert(jsErrors.length === 0, `JS errors: ${jsErrors.join("; ")}`);
    assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join("; ")}`);

    return { boot, offlineResolve, offlineSettingsDesc, layoutChecksCount: layoutChecks.length, offlineCheck, jsErrors: 0, consoleErrors: 0 };
  } finally {
    if (cdp) cdp.close();
    try { chrome.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

(async () => {
  console.log("1) Running static JS & JSON integrity checks...");
  const stat = runStaticChecks();
  console.log("Static OK:", JSON.stringify(stat));

  if (WAIT_FOR_LOCAL_VERSION) {
    console.log(`Waiting for live Cloudflare Pages deploy v${stat.version}...`);
    const ok = await waitForDeploy(stat.version);
    assert(ok, `Deploy timeout waiting for v${stat.version}`);
  }

  console.log("2) Running live HTTP, assetlinks & CDN checks...");
  const httpRes = await runHttpChecks();
  console.log("HTTP/CDN OK:", JSON.stringify(httpRes));

  console.log("3) Running Headless Chrome CDP full regression suite...");
  const browserRes = await runBrowserSuite(stat.version);
  console.log("BROWSER QA PASS:\n" + JSON.stringify(browserRes, null, 2));
})();
