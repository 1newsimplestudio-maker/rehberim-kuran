(function () {
  "use strict";

  const BASELINE_DATA = Array.isArray(window.QURAN_DATA) ? window.QURAN_DATA : [];
  const PDF_DATA = Array.isArray(window.PDF_QURAN_DATA) ? window.PDF_QURAN_DATA : [];
  const DB_NAME = "RehberimKuranAdminDB";
  const DB_VERSION = 1;
  const STORE_NAME = "adminStore";
  const LS_OVERRIDES_KEY = "rehberim_kuran_admin_overrides_v1";
  const LS_VERIFIED_KEY = "rehberim_kuran_admin_verified_v1";
  const LS_THEME_KEY = "huzur_kuran_app_state_v1";
  const LS_GH_KEY = "rehberim_kuran_admin_gh_cfg_v1";

  // Published verification flags (verse.verified === true in quran_data.js) -> seed map, then strip
  // the flag from baseline so edit/diff comparisons only look at text.
  const PUBLISHED_VERIFIED = {};
  BASELINE_DATA.forEach((s) => {
    (s.verses || []).forEach((v) => {
      if (v.verified === true) PUBLISHED_VERIFIED[`${s.id}:${String(v.verseNumber).trim()}`] = true;
      delete v.verified;
    });
  });

  let workingData = deepClone(BASELINE_DATA);
  let verifiedMap = {}; // { "surahId:verseNumber" -> true | false }
  let activeSurahId = 1;
  let sidebarFilter = "all"; // 'all' | 'pending' | 'verified' | 'edited'
  let sidebarQuery = "";
  let verseFilter = "all"; // 'all' | 'unverified' | 'edited'
  let viewMode = "list"; // 'list' | 'focus'
  let focusIdx = 0;
  let lastFocusedTextarea = null;
  let saveTimer = null;

  const baselineById = {};
  BASELINE_DATA.forEach((s) => {
    baselineById[s.id] = s;
  });

  // ==================== PDF REFERENCE (Diyanet Meâli PDF) ====================
  const pdfById = {};
  PDF_DATA.forEach((s) => {
    const byKey = {};
    const byNum = {};
    s.verses.forEach((v) => {
      byKey[v.n.join(",")] = v;
      v.n.forEach((n) => {
        byNum[n] = v;
      });
    });
    pdfById[s.id] = { byKey, byNum };
  });

  function parseVerseNums(verseNumber) {
    const out = [];
    String(verseNumber).replace(/(\d+)\s*[-–]\s*(\d+)|(\d+)/g, (m, a, b, single) => {
      if (single) out.push(Number(single));
      else for (let i = Number(a); i <= Number(b); i++) out.push(i);
      return m;
    });
    return out;
  }

  // Returns { text, pages, nums, exact } or null
  function getPdfVerse(surahId, verseNumber) {
    const ref = pdfById[surahId];
    if (!ref) return null;
    const nums = parseVerseNums(verseNumber);
    if (!nums.length) return null;
    const exact = ref.byKey[nums.join(",")];
    if (exact) return { text: exact.t, pages: [exact.p], nums: exact.n, exact: true };
    const parts = [];
    nums.forEach((n) => {
      const v = ref.byNum[n];
      if (v && !parts.includes(v)) parts.push(v);
    });
    if (!parts.length) return null;
    return {
      text: parts.map((p) => p.t).join(" "),
      pages: [...new Set(parts.map((p) => p.p))],
      nums: parts.flatMap((p) => p.n),
      exact: false,
    };
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // Word-level LCS diff. Returns marks for words not shared in order.
  function wordDiff(aText, bText) {
    const a = String(aText || "").trim().split(/\s+/).filter(Boolean);
    const b = String(bText || "").trim().split(/\s+/).filter(Boolean);
    const n = a.length;
    const m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const aMark = new Array(n).fill(true);
    const bMark = new Array(m).fill(true);
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) {
        aMark[i] = false;
        bMark[j] = false;
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        i++;
      } else {
        j++;
      }
    }
    const diffCount = aMark.filter(Boolean).length + bMark.filter(Boolean).length;
    return { a, b, aMark, bMark, diffCount };
  }

  function renderMarkedWords(words, marks) {
    return words.map((w, i) => (marks[i] ? `<mark class="diff-word">${escapeHtml(w)}</mark>` : escapeHtml(w))).join(" ");
  }

  // DOM References
  const htmlEl = document.documentElement;
  const metaThemeColor = document.getElementById("meta-theme-color");
  const autosaveStatus = document.getElementById("autosave-status");
  const diffCountPill = document.getElementById("diff-count-pill");
  const btnToggleSidebar = document.getElementById("btn-toggle-sidebar");
  const adminSidebar = document.getElementById("admin-sidebar");
  const sidebarBackdrop = document.getElementById("sidebar-backdrop");
  const globalVerifyText = document.getElementById("global-verify-text");
  const globalVerifyBar = document.getElementById("global-verify-bar");
  const globalSurahDone = document.getElementById("global-surah-done");
  const globalEditedCount = document.getElementById("global-edited-count");
  const surahSearchInput = document.getElementById("surah-search-input");
  const sidebarFilterBtns = document.querySelectorAll(".filter-chip");
  const surahNavList = document.getElementById("surah-nav-list");

  const editorSurahTitle = document.getElementById("editor-surah-title");
  const editorSurahBadge = document.getElementById("editor-surah-badge");
  const editorSurahMeta = document.getElementById("editor-surah-meta");
  const btnToggleIntro = document.getElementById("btn-toggle-intro");
  const btnVerifyAllSurah = document.getElementById("btn-verify-all-surah");
  const surahMetaPanel = document.getElementById("surah-meta-panel");
  const inputSurahName = document.getElementById("input-surah-name");
  const inputSurahPeriod = document.getElementById("input-surah-period");
  const inputSurahTotal = document.getElementById("input-surah-total");
  const inputSurahIntro = document.getElementById("input-surah-intro");

  const btnModeList = document.getElementById("btn-mode-list");
  const btnModeFocus = document.getElementById("btn-mode-focus");
  const btnModeVerify = document.getElementById("btn-mode-verify");
  const btnHeaderVerifyTest = document.getElementById("btn-header-verify-test");
  const verseFilterSelect = document.getElementById("verse-filter-select");
  const verseJumpInput = document.getElementById("verse-jump-input");
  const btnVerseJump = document.getElementById("btn-verse-jump");
  const charBtns = document.querySelectorAll(".char-btn");
  const btnAddVerseEnd = document.getElementById("btn-add-verse-end");
  const versesWorkspace = document.getElementById("verses-workspace");

  const btnAdminTheme = document.getElementById("btn-admin-theme");
  const iconThemeMoon = document.getElementById("icon-theme-moon");
  const iconThemeSun = document.getElementById("icon-theme-sun");

  // Modals
  const btnGlobalSearch = document.getElementById("btn-global-search");
  const modalGlobalSearch = document.getElementById("modal-global-search");
  const btnCloseGlobalSearch = document.getElementById("btn-close-global-search");
  const globalSearchInput = document.getElementById("global-search-input");
  const globalSearchStats = document.getElementById("global-search-stats");
  const globalSearchResults = document.getElementById("global-search-results");

  const modalPreview = document.getElementById("modal-preview");
  const btnClosePreview = document.getElementById("btn-close-preview");
  const previewTopPill = document.getElementById("preview-top-pill");
  const previewVerseText = document.getElementById("preview-verse-text");
  const previewVerseRef = document.getElementById("preview-verse-ref");

  const btnOpenDiff = document.getElementById("btn-open-diff");
  const modalDiff = document.getElementById("modal-diff");
  const btnCloseDiff = document.getElementById("btn-close-diff");
  const diffSummaryText = document.getElementById("diff-summary-text");
  const diffList = document.getElementById("diff-list");

  const btnOpenPublish = document.getElementById("btn-open-publish");
  const modalPublish = document.getElementById("modal-publish");
  const btnClosePublish = document.getElementById("btn-close-publish");
  const tabBtnGithub = document.getElementById("tab-btn-github");
  const tabBtnFiles = document.getElementById("tab-btn-files");
  const tabPanelGithub = document.getElementById("tab-panel-github");
  const tabPanelFiles = document.getElementById("tab-panel-files");

  const ghOwnerInput = document.getElementById("gh-owner");
  const ghRepoInput = document.getElementById("gh-repo");
  const ghBranchInput = document.getElementById("gh-branch");
  const ghTokenInput = document.getElementById("gh-token");
  const btnToggleToken = document.getElementById("btn-toggle-token");
  const ghCommitMsgInput = document.getElementById("gh-commit-msg");
  const btnPublishGithub = document.getElementById("btn-publish-github");
  const btnClearToken = document.getElementById("btn-clear-token");
  const publishLog = document.getElementById("publish-log");

  const btnDownloadJs = document.getElementById("btn-download-js");
  const btnDownloadJson = document.getElementById("btn-download-json");
  const btnDownloadBackup = document.getElementById("btn-download-backup");
  const inputImportBackup = document.getElementById("input-import-backup");
  const btnResetAll = document.getElementById("btn-reset-all");
  const adminToast = document.getElementById("admin-toast");

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  let toastTimer = null;
  function showToast(msg) {
    adminToast.textContent = msg;
    adminToast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => adminToast.classList.add("hidden"), 2500);
  }

  // ==================== INDEXEDDB + LOCAL OVERRIDE SYNC ====================
  function openAdminDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error("IndexedDB yok"));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(key) {
    try {
      const db = await openAdminDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      return null;
    }
  }

  async function idbSet(key, val) {
    try {
      const db = await openAdminDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const req = tx.objectStore(STORE_NAME).put(val, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (e) {}
  }

  function syncOverridesToLocalStorage() {
    const modifiedSurahs = {};
    workingData.forEach((s) => {
      const base = baselineById[s.id];
      if (!base || JSON.stringify(s) !== JSON.stringify(base)) {
        modifiedSurahs[s.id] = s;
      }
    });
    try {
      if (Object.keys(modifiedSurahs).length > 0) {
        localStorage.setItem(LS_OVERRIDES_KEY, JSON.stringify(modifiedSurahs));
      } else {
        localStorage.removeItem(LS_OVERRIDES_KEY);
      }
      localStorage.setItem(LS_VERIFIED_KEY, JSON.stringify(verifiedMap));
    } catch (e) {
      // If localStorage quota is ever exceeded, IndexedDB still holds the complete working copy.
    }
  }

  function schedulePersist(immediate = false) {
    autosaveStatus.textContent = "Kaydediliyor...";
    clearTimeout(saveTimer);
    const run = async () => {
      reindexAll();
      await idbSet("workingData", workingData);
      await idbSet("verifiedMap", verifiedMap);
      syncOverridesToLocalStorage();
      const now = new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      autosaveStatus.textContent = `Otomatik kaydedildi (${now})`;
      updateGlobalStats();
    };
    if (immediate) {
      run();
    } else {
      saveTimer = setTimeout(run, 250);
    }
  }

  function reindexAll() {
    workingData.forEach((s) => {
      s.verses.forEach((v, idx) => {
        v.index = idx + 1;
      });
    });
  }

  // ==================== VERIFY & DIFF HELPERS ====================
  function verseVerifyKey(surahId, verseNumber) {
    return `${surahId}:${String(verseNumber).trim()}`;
  }

  function isVerseVerified(surahId, verseNumber) {
    return verifiedMap[verseVerifyKey(surahId, verseNumber)] === true;
  }

  function setVerseVerified(surahId, verseNumber, flag) {
    const key = verseVerifyKey(surahId, verseNumber);
    if (flag) {
      verifiedMap[key] = true;
    } else if (PUBLISHED_VERIFIED[key]) {
      verifiedMap[key] = false; // explicit un-verify of a published verse
    } else {
      delete verifiedMap[key];
    }
  }

  // Data written to quran_data.js / quran_data.json: verified verses carry `verified: true`.
  function buildExportData() {
    reindexAll();
    const out = deepClone(workingData);
    out.forEach((s) => {
      s.verses.forEach((v) => {
        delete v.verified;
        if (isVerseVerified(s.id, v.verseNumber)) v.verified = true;
      });
    });
    return out;
  }

  function isVerseEdited(surahId, verse) {
    const base = baselineById[surahId];
    if (!base) return true;
    const baseMatch = base.verses.find((bv) => bv.verseNumber === verse.verseNumber);
    if (!baseMatch) return true;
    return baseMatch.text !== verse.text;
  }

  function isSurahEdited(surah) {
    const base = baselineById[surah.id];
    if (!base) return true;
    return JSON.stringify(surah) !== JSON.stringify(base);
  }

  function computeDiffEntries() {
    const entries = [];
    workingData.forEach((s) => {
      const base = baselineById[s.id];
      if (!base) return;
      if (s.name !== base.name || s.revelationType !== base.revelationType || s.totalVerses !== base.totalVerses || s.intro !== base.intro) {
        entries.push({
          type: "meta",
          surahId: s.id,
          surahName: s.name,
          label: `${s.id}. ${s.name} — Sûre Bilgisi / Giriş`,
          oldText: `${base.name} (${base.revelationType}, ${base.totalVerses} âyet) — ${base.intro}`,
          newText: `${s.name} (${s.revelationType}, ${s.totalVerses} âyet) — ${s.intro}`,
        });
      }
      const baseMap = {};
      base.verses.forEach((bv) => {
        baseMap[bv.verseNumber] = bv.text;
      });
      const curMap = {};
      s.verses.forEach((cv) => {
        curMap[cv.verseNumber] = cv.text;
        if (!(cv.verseNumber in baseMap)) {
          entries.push({
            type: "added",
            surahId: s.id,
            surahName: s.name,
            verseNumber: cv.verseNumber,
            label: `${s.name} Sûresi • ${cv.verseNumber}. Âyet (Yeni/Bölünen)`,
            oldText: "(Orijinalde ayrı kart olarak yok)",
            newText: cv.text,
          });
        } else if (baseMap[cv.verseNumber] !== cv.text) {
          entries.push({
            type: "edited",
            surahId: s.id,
            surahName: s.name,
            verseNumber: cv.verseNumber,
            label: `${s.name} Sûresi • ${cv.verseNumber}. Âyet (Düzenlendi)`,
            oldText: baseMap[cv.verseNumber],
            newText: cv.text,
          });
        }
      });
      base.verses.forEach((bv) => {
        if (!(bv.verseNumber in curMap)) {
          entries.push({
            type: "removed",
            surahId: s.id,
            surahName: s.name,
            verseNumber: bv.verseNumber,
            label: `${s.name} Sûresi • ${bv.verseNumber}. Âyet (Kaldırıldı/Numarası Değişti)`,
            oldText: bv.text,
            newText: "(Kaldırıldı)",
          });
        }
      });
    });
    return entries;
  }

  // ==================== STATS & SIDEBAR ====================
  function getSurahStats(surah) {
    const total = surah.verses.length;
    let verifiedCount = 0;
    surah.verses.forEach((v) => {
      if (isVerseVerified(surah.id, v.verseNumber)) verifiedCount++;
    });
    return { total, verifiedCount, allDone: total > 0 && verifiedCount === total };
  }

  function updateGlobalStats() {
    let totalCards = 0;
    let verifiedCards = 0;
    let surahsDone = 0;

    workingData.forEach((s) => {
      const st = getSurahStats(s);
      totalCards += st.total;
      verifiedCards += st.verifiedCount;
      if (st.allDone) surahsDone++;
    });

    const pct = totalCards > 0 ? Math.round((verifiedCards / totalCards) * 100) : 0;
    globalVerifyText.textContent = `${verifiedCards} / ${totalCards} (%${pct})`;
    globalVerifyBar.style.width = `${pct}%`;
    globalSurahDone.textContent = `${surahsDone} / 114 Sûre Tamam`;

    const diffs = computeDiffEntries();
    globalEditedCount.textContent = `${diffs.length} Değişiklik`;
    diffCountPill.textContent = String(diffs.length);
    diffCountPill.classList.toggle("hidden", diffs.length === 0);

    const active = getActiveSurah();
    if (active) {
      const st = getSurahStats(active);
      editorSurahBadge.textContent = `${st.verifiedCount} / ${st.total} Doğrulandı`;
      editorSurahBadge.classList.toggle("done", st.allDone);
      btnVerifyAllSurah.innerHTML = st.allDone
        ? "<span>↺ Sûre Doğrulamasını Kaldır</span>"
        : "<span>✓ Sûreyi Doğrulandı İşaretle</span>";
    }
  }

  function renderSidebar() {
    const q = sidebarQuery.trim().toLocaleLowerCase("tr-TR");
    const frag = document.createDocumentFragment();

    workingData.forEach((s) => {
      const st = getSurahStats(s);
      const edited = isSurahEdited(s);

      if (sidebarFilter === "pending" && st.allDone) return;
      if (sidebarFilter === "verified" && !st.allDone) return;
      if (sidebarFilter === "edited" && !edited) return;

      if (q) {
        const matchId = String(s.id).includes(q);
        const matchName = s.name.toLocaleLowerCase("tr-TR").includes(q);
        if (!matchId && !matchName) return;
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `surah-nav-item${s.id === activeSurahId ? " active" : ""}`;
      btn.innerHTML = `
        <div class="surah-nav-left">
          <span class="surah-num-box">${s.id}</span>
          <div style="min-width:0;">
            <div class="surah-nav-name"></div>
            <div class="surah-nav-sub">${s.revelationType} • ${s.totalVerses} Âyet</div>
          </div>
        </div>
        <div class="surah-nav-right">
          ${edited ? '<span class="edited-dot" title="Düzenlenmiş"></span>' : ""}
          <span class="verify-pill${st.allDone ? " done" : ""}">${st.verifiedCount}/${st.total}</span>
        </div>
      `;
      btn.querySelector(".surah-nav-name").textContent = s.name;
      btn.addEventListener("click", () => {
        activeSurahId = s.id;
        focusIdx = 0;
        closeMobileSidebar();
        renderSidebar();
        renderActiveSurah();
      });
      frag.appendChild(btn);
    });

    surahNavList.innerHTML = "";
    surahNavList.appendChild(frag);
  }

  function getActiveSurah() {
    return workingData.find((s) => s.id === activeSurahId) || workingData[0];
  }

  // ==================== SURAH HEADER & VERSE WORKSPACE ====================
  function renderActiveSurah() {
    const surah = getActiveSurah();
    if (!surah) return;

    editorSurahTitle.textContent = `${surah.id}. ${surah.name} Sûresi`;
    editorSurahMeta.textContent = `${surah.revelationType} Dönemi • ${surah.totalVerses} Âyet • ${surah.verses.length} Kart`;

    inputSurahName.value = surah.name;
    inputSurahPeriod.value = surah.revelationType === "Medine" ? "Medine" : "Mekke";
    inputSurahTotal.value = surah.totalVerses;
    inputSurahIntro.value = surah.intro || "";

    updateGlobalStats();
    renderVersesWorkspace();
  }

  function getFilteredVerses(surah) {
    return surah.verses
      .map((v, idx) => ({ verse: v, idx }))
      .filter(({ verse }) => {
        if (verseFilter === "unverified") return !isVerseVerified(surah.id, verse.verseNumber);
        if (verseFilter === "edited") return isVerseEdited(surah.id, verse);
        return true;
      });
  }

  function buildVerseCardElement(surah, verse, realIdx, isFocus) {
    const card = document.createElement("article");
    const verified = isVerseVerified(surah.id, verse.verseNumber);
    const edited = isVerseEdited(surah.id, verse);
    const nums = String(verse.verseNumber).match(/\d+/g) || [];
    const canSplit = nums.length > 1;

    card.className = `verse-editor-card${verified ? " is-verified" : ""}${edited ? " is-edited" : ""}${isFocus ? " focus-card" : ""}`;
    card.dataset.verseIdx = String(realIdx);

    const statusLabel = verified ? "✓ Doğrulandı" : edited ? "Düzenlendi" : "Bekliyor";
    const statusClass = verified ? "verified" : edited ? "edited" : "";

    card.innerHTML = `
      <div class="verse-card-head">
        <div class="verse-num-wrap">
          <span class="verse-num-label">Âyet No:</span>
          <input type="text" class="verse-num-input" title="Âyet numarası (ör: 1 veya 2, 3, 4)" />
          <span class="status-tag ${statusClass}">${statusLabel}</span>
        </div>
        <div class="verse-card-tools">
          <button type="button" class="mini-btn btn-preview-card" title="Mobil Kart Önizleme">👁 Önizle</button>
          ${canSplit ? '<button type="button" class="mini-btn btn-split-verse" title="Birleşik âyetleri ayrı kartlara böl">✂ Ayır</button>' : ""}
          <button type="button" class="mini-btn btn-insert-after" title="Altına yeni âyet kartı ekle">+ Ekle</button>
          <button type="button" class="mini-btn btn-revert-verse" title="Orijinal metne döndür">↺ Sıfırla</button>
          <button type="button" class="mini-btn danger btn-delete-verse" title="Bu âyet kartını sil">Sil</button>
        </div>
      </div>

      <div class="verse-compare-grid">
        <div class="pdf-ref-pane">
          <div class="pane-label"><span>PDF (Diyanet Meâli)</span><span class="pdf-page-tag"></span></div>
          <div class="pdf-ref-text"></div>
          <div class="pdf-match-tag"></div>
        </div>
        <div class="sys-pane">
          <div class="pane-label"><span>Sistemimizdeki Metin</span></div>
          <textarea class="verse-textarea" placeholder="Âyetin Türkçe mealini buraya yazın..."></textarea>
        </div>
      </div>

      <div class="verse-card-foot">
        <span class="char-counter">${verse.text.length} karakter • ${(verse.text.trim() ? verse.text.trim().split(/\s+/).length : 0)} kelime</span>
        <button type="button" class="mini-btn btn-verify-verse${verified ? " verify-active" : ""}">
          ${verified ? "✓ Doğrulandı" : "Doğrulandı İşaretle"}
        </button>
      </div>
    `;

    const numInput = card.querySelector(".verse-num-input");
    const textarea = card.querySelector(".verse-textarea");
    const counterEl = card.querySelector(".char-counter");
    const statusTag = card.querySelector(".status-tag");
    const verifyBtn = card.querySelector(".btn-verify-verse");

    numInput.value = verse.verseNumber;
    textarea.value = verse.text;

    const pdfTextEl = card.querySelector(".pdf-ref-text");
    const pdfPageTag = card.querySelector(".pdf-page-tag");
    const pdfMatchTag = card.querySelector(".pdf-match-tag");
    const refreshPdfPane = () => {
      const pdf = getPdfVerse(surah.id, verse.verseNumber);
      if (!pdf) {
        pdfTextEl.textContent = "Bu âyet numarası PDF verisinde bulunamadı.";
        pdfPageTag.textContent = "";
        pdfMatchTag.textContent = "";
        pdfMatchTag.className = "pdf-match-tag";
        return;
      }
      const df = wordDiff(pdf.text, textarea.value);
      pdfTextEl.innerHTML = renderMarkedWords(df.a, df.aMark);
      pdfPageTag.textContent = `PDF s. ${pdf.pages.join(", ")}${pdf.exact ? "" : " • numara grubu farklı"}`;
      const same = pdf.text.trim() === textarea.value.trim();
      pdfMatchTag.textContent = same ? "✓ Birebir aynı" : `${df.diffCount} kelime farkı (işaretli)`;
      pdfMatchTag.className = `pdf-match-tag ${same ? "ok" : "bad"}`;
    };
    refreshPdfPane();

    const autoResize = () => {
      textarea.style.height = "auto";
      textarea.style.height = `${Math.max(isFocus ? 155 : 76, textarea.scrollHeight + 4)}px`;
    };
    requestAnimationFrame(autoResize);

    textarea.addEventListener("focus", () => {
      lastFocusedTextarea = textarea;
    });

    numInput.addEventListener("change", () => {
      const oldNum = verse.verseNumber;
      const newNum = numInput.value.trim();
      if (!newNum) {
        numInput.value = oldNum;
        showToast("Âyet numarası boş bırakılamaz");
        return;
      }
      if (newNum !== oldNum) {
        const wasVerified = isVerseVerified(surah.id, oldNum);
        setVerseVerified(surah.id, oldNum, false);
        verse.verseNumber = newNum;
        if (wasVerified) setVerseVerified(surah.id, newNum, true);
        schedulePersist();
        renderSidebar();
        renderVersesWorkspace();
      }
    });

    textarea.addEventListener("input", () => {
      verse.text = textarea.value;
      autoResize();
      refreshPdfPane();
      const wCount = verse.text.trim() ? verse.text.trim().split(/\s+/).length : 0;
      counterEl.textContent = `${verse.text.length} karakter • ${wCount} kelime`;

      const nowEdited = isVerseEdited(surah.id, verse);
      card.classList.toggle("is-edited", nowEdited);
      if (!isVerseVerified(surah.id, verse.verseNumber)) {
        statusTag.textContent = nowEdited ? "Düzenlendi" : "Bekliyor";
        statusTag.className = `status-tag${nowEdited ? " edited" : ""}`;
      }
      schedulePersist();
    });

    verifyBtn.addEventListener("click", () => {
      const nextState = !isVerseVerified(surah.id, verse.verseNumber);
      setVerseVerified(surah.id, verse.verseNumber, nextState);
      schedulePersist(true);
      renderSidebar();
      renderVersesWorkspace();
      if (nextState) {
        showToast(`${surah.name} ${verse.verseNumber}. âyet doğrulandı ✓`);
      }
    });

    card.querySelector(".btn-preview-card").addEventListener("click", () => {
      previewTopPill.textContent = `${verse.verseNumber}. Âyet`;
      previewVerseText.textContent = textarea.value;
      previewVerseRef.textContent = `(${surah.name.toLocaleLowerCase("tr-TR")} sûresi, ${verse.verseNumber}. âyet)`;
      modalPreview.classList.remove("hidden");
    });

    const splitBtn = card.querySelector(".btn-split-verse");
    if (splitBtn) {
      splitBtn.addEventListener("click", () => {
        if (!confirm(`${verse.verseNumber}. birleşik kartını (${nums.join(", ")}) ayrı âyet kartlarına bölmek istiyor musunuz?`)) return;
        const firstText = verse.text;
        const newCards = nums.map((n, i) => ({
          verseNumber: String(n),
          text: i === 0 ? firstText : "",
          index: realIdx + i + 1,
        }));
        setVerseVerified(surah.id, verse.verseNumber, false);
        surah.verses.splice(realIdx, 1, ...newCards);
        schedulePersist(true);
        renderSidebar();
        renderActiveSurah();
        showToast(`${nums.length} ayrı âyet kartına bölündü`);
      });
    }

    card.querySelector(".btn-insert-after").addEventListener("click", () => {
      const lastNums = String(verse.verseNumber).match(/\d+/g);
      const suggested = lastNums ? String(Number(lastNums[lastNums.length - 1]) + 1) : String(realIdx + 2);
      surah.verses.splice(realIdx + 1, 0, {
        verseNumber: suggested,
        text: "",
        index: realIdx + 2,
      });
      if (viewMode === "focus") focusIdx = realIdx + 1;
      schedulePersist(true);
      renderSidebar();
      renderActiveSurah();
      showToast(`Yeni ${suggested}. âyet kartı eklendi`);
    });

    card.querySelector(".btn-revert-verse").addEventListener("click", () => {
      const base = baselineById[surah.id];
      const baseMatch = base && base.verses.find((bv) => bv.verseNumber === verse.verseNumber);
      if (!baseMatch) {
        showToast("Bu âyet numarası orijinal metinde bulunamadı");
        return;
      }
      if (verse.text === baseMatch.text) {
        showToast("Bu âyet zaten orijinal hâlinde");
        return;
      }
      if (!confirm(`${verse.verseNumber}. âyeti ilk hâline döndürmek istiyor musunuz?`)) return;
      verse.text = baseMatch.text;
      schedulePersist(true);
      renderSidebar();
      renderVersesWorkspace();
      showToast("Orijinal metne döndürüldü");
    });

    card.querySelector(".btn-delete-verse").addEventListener("click", () => {
      if (surah.verses.length <= 1) {
        showToast("Sûrede en az 1 âyet kartı kalmalıdır");
        return;
      }
      if (!confirm(`${surah.name} ${verse.verseNumber}. âyet kartını silmek istediğinize emin misiniz?`)) return;
      setVerseVerified(surah.id, verse.verseNumber, false);
      surah.verses.splice(realIdx, 1);
      if (focusIdx >= surah.verses.length) focusIdx = surah.verses.length - 1;
      schedulePersist(true);
      renderSidebar();
      renderActiveSurah();
      showToast("Âyet kartı silindi");
    });

    return card;
  }

  function renderVersesWorkspace() {
    const surah = getActiveSurah();
    if (!surah) return;

    if (viewMode === "verify") {
      renderVerifyTest();
      return;
    }

    const filtered = getFilteredVerses(surah);
    versesWorkspace.innerHTML = "";

    if (filtered.length === 0) {
      versesWorkspace.innerHTML = `
        <div class="verse-editor-card" style="text-align:center; padding: 36px 20px;">
          <p style="color:var(--text-muted); font-size:14px;">Seçili filtreye uygun âyet bulunamadı.</p>
        </div>
      `;
      return;
    }

    if (viewMode === "focus") {
      if (focusIdx < 0) focusIdx = 0;
      if (focusIdx >= surah.verses.length) focusIdx = surah.verses.length - 1;
      const verse = surah.verses[focusIdx];

      const shell = document.createElement("div");
      shell.className = "focus-shell";

      const navBar = document.createElement("div");
      navBar.className = "focus-nav-bar";
      navBar.innerHTML = `
        <button type="button" class="btn-soft" id="btn-focus-prev" ${focusIdx === 0 ? "disabled" : ""}>← Önceki Âyet</button>
        <span class="focus-counter">${focusIdx + 1} / ${surah.verses.length} Kart (${verse.verseNumber}. Âyet)</span>
        <button type="button" class="btn-soft" id="btn-focus-next" ${focusIdx >= surah.verses.length - 1 ? "disabled" : ""}>Sonraki Âyet →</button>
      `;

      const card = buildVerseCardElement(surah, verse, focusIdx, true);

      const cta = document.createElement("div");
      cta.className = "focus-bottom-cta";
      cta.innerHTML = `
        <span class="muted-hint" style="margin:0;">İpucu: <strong>Ctrl + Enter</strong> ile doğrulayıp sonraki âyete geçebilirsiniz.</span>
        <button type="button" class="btn-primary-lg" id="btn-focus-verify-next">
          ✓ Doğrula ve Sonrakine Geç →
        </button>
      `;

      shell.appendChild(navBar);
      shell.appendChild(card);
      shell.appendChild(cta);
      versesWorkspace.appendChild(shell);

      const focusTextarea = card.querySelector(".verse-textarea");
      lastFocusedTextarea = focusTextarea;

      const advanceFocus = () => {
        setVerseVerified(surah.id, verse.verseNumber, true);
        if (focusIdx < surah.verses.length - 1) {
          focusIdx++;
        } else {
          showToast(`${surah.name} Sûresindeki tüm kartlar tamamlandı!`);
        }
        schedulePersist(true);
        renderSidebar();
        renderActiveSurah();
      };

      focusTextarea.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          advanceFocus();
        }
      });

      shell.querySelector("#btn-focus-prev").addEventListener("click", () => {
        if (focusIdx > 0) {
          focusIdx--;
          renderVersesWorkspace();
        }
      });

      shell.querySelector("#btn-focus-next").addEventListener("click", () => {
        if (focusIdx < surah.verses.length - 1) {
          focusIdx++;
          renderVersesWorkspace();
        }
      });

      shell.querySelector("#btn-focus-verify-next").addEventListener("click", advanceFocus);
      return;
    }

    const frag = document.createDocumentFragment();
    filtered.forEach(({ verse, idx }) => {
      frag.appendChild(buildVerseCardElement(surah, verse, idx, false));
    });
    versesWorkspace.appendChild(frag);
  }

  // ==================== DOĞRULAMA TESTİ (PDF ↔ SİSTEM) ====================
  function findNextUnverified(startSurahId) {
    const n = workingData.length;
    let startIdx = workingData.findIndex((s) => s.id === startSurahId);
    if (startIdx < 0) startIdx = 0;
    for (let k = 0; k < n; k++) {
      const s = workingData[(startIdx + k) % n];
      for (let i = 0; i < s.verses.length; i++) {
        if (!isVerseVerified(s.id, s.verses[i].verseNumber)) return { surah: s, idx: i };
      }
    }
    return null;
  }

  function renderVerifyTest() {
    const next = findNextUnverified(activeSurahId);
    versesWorkspace.innerHTML = "";

    let totalCards = 0;
    let verifiedCards = 0;
    workingData.forEach((s) => {
      const st = getSurahStats(s);
      totalCards += st.total;
      verifiedCards += st.verifiedCount;
    });

    if (!next) {
      versesWorkspace.innerHTML = `
        <div class="verify-test-shell"><div class="verify-done-card">
          <h3>✓ Tüm âyetler doğrulandı</h3>
          <p>${verifiedCards} / ${totalCards} kart doğrulandı. Değişikliklerin canlı sitede görünmesi için <strong>Yayınla / İndir</strong> menüsünden yayınlayın.</p>
        </div></div>`;
      return;
    }

    if (next.surah.id !== activeSurahId) {
      activeSurahId = next.surah.id;
      renderSidebar();
      renderActiveSurah(); // re-enters renderVerifyTest via renderVersesWorkspace
      return;
    }

    const surah = next.surah;
    const verse = surah.verses[next.idx];
    const pdf = getPdfVerse(surah.id, verse.verseNumber);
    const remaining = totalCards - verifiedCards;
    const pct = totalCards ? Math.round((verifiedCards / totalCards) * 100) : 0;
    let editing = false;

    const shell = document.createElement("div");
    shell.className = "verify-test-shell";
    shell.innerHTML = `
      <div class="verify-test-top">
        <div>
          <div class="verify-test-title">Doğrulama Testi</div>
          <div class="verify-test-ref"></div>
        </div>
        <div class="verify-test-progress">
          <span>Doğrulanan: <strong>${verifiedCards} / ${totalCards}</strong> (%${pct}) • Kalan: <strong>${remaining}</strong></span>
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        </div>
      </div>
      <div class="verify-split">
        <section class="verify-col pdf-col">
          <div class="verify-col-head">
            <span>PDF — Diyanet Meâli (Referans)</span>
            <span class="pdf-page-tag"></span>
          </div>
          <div class="verify-col-ref vt-pdf-ref"></div>
          <div class="verify-text vt-pdf-text"></div>
        </section>
        <section class="verify-col sys-col">
          <div class="verify-col-head">
            <span>Sistemimizdeki Metin</span>
            <span class="pdf-match-tag vt-match"></span>
          </div>
          <div class="verify-col-ref vt-sys-ref"></div>
          <div class="verify-text vt-sys-text"></div>
          <textarea class="verse-textarea vt-sys-edit hidden"></textarea>
          <div class="vt-edit-tools hidden">
            <button type="button" class="btn-soft-sm vt-copy-pdf">← PDF Metnini Buraya Aktar</button>
            <button type="button" class="btn-soft-sm vt-cancel-edit">Vazgeç</button>
          </div>
        </section>
      </div>
      <div class="verify-actions">
        <span class="muted-hint" style="margin:0;">İpucu: <strong>Ctrl + Enter</strong> = Doğrula / Kaydet ve Doğrula</span>
        <div class="verify-actions-btns">
          <button type="button" class="btn-soft vt-btn-edit">✎ Düzelt</button>
          <button type="button" class="btn-primary-lg vt-btn-verify">✓ Doğrula ve Sonrakine Geç →</button>
        </div>
      </div>
    `;

    const refText = `${surah.id}. ${surah.name} Sûresi • ${verse.verseNumber}. Âyet`;
    shell.querySelector(".verify-test-ref").textContent = refText;
    shell.querySelector(".vt-sys-ref").textContent = refText;
    const pdfRefEl = shell.querySelector(".vt-pdf-ref");
    const pdfTextEl = shell.querySelector(".vt-pdf-text");
    const pdfPageTag = shell.querySelector(".pdf-page-tag");
    const sysTextEl = shell.querySelector(".vt-sys-text");
    const sysEdit = shell.querySelector(".vt-sys-edit");
    const editTools = shell.querySelector(".vt-edit-tools");
    const matchTag = shell.querySelector(".vt-match");
    const btnEdit = shell.querySelector(".vt-btn-edit");
    const btnVerify = shell.querySelector(".vt-btn-verify");

    if (pdf) {
      pdfRefEl.textContent = `${surah.id}. ${surah.name} Sûresi • ${pdf.nums.join(", ")}. Âyet`;
      pdfPageTag.textContent = `PDF s. ${pdf.pages.join(", ")}`;
    } else {
      pdfRefEl.textContent = "PDF verisinde bu âyet numarası bulunamadı.";
    }

    const refresh = () => {
      const current = editing ? sysEdit.value : verse.text;
      if (!pdf) {
        pdfTextEl.textContent = "—";
        sysTextEl.textContent = current;
        matchTag.textContent = "PDF karşılığı yok";
        matchTag.className = "pdf-match-tag vt-match bad";
        return;
      }
      const df = wordDiff(pdf.text, current);
      pdfTextEl.innerHTML = renderMarkedWords(df.a, df.aMark);
      sysTextEl.innerHTML = renderMarkedWords(df.b, df.bMark);
      const same = pdf.text.trim() === current.trim();
      matchTag.textContent = same ? "✓ Birebir aynı" : `${df.diffCount} kelime farkı`;
      matchTag.className = `pdf-match-tag vt-match ${same ? "ok" : "bad"}`;
    };

    const setEditing = (on) => {
      editing = on;
      sysTextEl.classList.toggle("hidden", on);
      sysEdit.classList.toggle("hidden", !on);
      editTools.classList.toggle("hidden", !on);
      btnEdit.classList.toggle("hidden", on);
      btnVerify.textContent = on ? "✓ Kaydet ve Doğrula →" : "✓ Doğrula ve Sonrakine Geç →";
      if (on) {
        sysEdit.value = verse.text;
        sysEdit.style.height = "auto";
        sysEdit.style.height = `${Math.max(160, sysEdit.scrollHeight + 4)}px`;
        lastFocusedTextarea = sysEdit;
        sysEdit.focus();
      }
      refresh();
    };

    const doVerify = () => {
      if (editing) {
        const newText = sysEdit.value;
        if (!newText.trim()) {
          showToast("Âyet metni boş bırakılamaz");
          return;
        }
        verse.text = newText;
      }
      setVerseVerified(surah.id, verse.verseNumber, true);
      schedulePersist(true);
      showToast(`${surah.name} ${verse.verseNumber}. âyet doğrulandı ✓`);
      renderSidebar();
      updateGlobalStats();
      renderVerifyTest();
    };

    sysEdit.addEventListener("input", () => {
      sysEdit.style.height = "auto";
      sysEdit.style.height = `${Math.max(160, sysEdit.scrollHeight + 4)}px`;
      refresh();
    });
    sysEdit.addEventListener("focus", () => {
      lastFocusedTextarea = sysEdit;
    });
    shell.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        doVerify();
      }
    });
    btnEdit.addEventListener("click", () => setEditing(true));
    shell.querySelector(".vt-cancel-edit").addEventListener("click", () => setEditing(false));
    shell.querySelector(".vt-copy-pdf").addEventListener("click", () => {
      if (!pdf) return;
      sysEdit.value = pdf.text;
      sysEdit.dispatchEvent(new Event("input", { bubbles: true }));
      sysEdit.focus();
    });
    btnVerify.addEventListener("click", doVerify);

    refresh();
    versesWorkspace.appendChild(shell);
    btnVerify.focus({ preventScroll: true });
  }

  // ==================== SPECIAL CHARACTER INSERTION ====================
  function insertAtCursor(textarea, ch) {
    if (!textarea) return;
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    const val = textarea.value;
    textarea.value = val.slice(0, start) + ch + val.slice(end);
    textarea.selectionStart = textarea.selectionEnd = start + ch.length;
    textarea.focus();
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  }

  // ==================== JUMP TO VERSE ====================
  function jumpToVerseNumber(queryStr) {
    const surah = getActiveSurah();
    const q = (queryStr || "").trim();
    if (!surah || !q) return;

    const idx = surah.verses.findIndex((v) => {
      if (v.verseNumber === q) return true;
      const nums = String(v.verseNumber).match(/\d+/g) || [];
      return nums.includes(q);
    });

    if (idx < 0) {
      showToast(`${q}. âyet bu sûrede bulunamadı`);
      return;
    }

    if (viewMode === "focus") {
      focusIdx = idx;
      renderVersesWorkspace();
    } else {
      if (verseFilter !== "all") {
        verseFilter = "all";
        verseFilterSelect.value = "all";
        renderVersesWorkspace();
      }
      const target = versesWorkspace.querySelector(`[data-verse-idx="${idx}"]`);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.classList.add("is-focused-highlight");
        setTimeout(() => target.classList.remove("is-focused-highlight"), 1600);
      }
    }
  }

  // ==================== GLOBAL SEARCH ====================
  function runGlobalSearch(q) {
    const term = (q || "").trim().toLocaleLowerCase("tr-TR");
    globalSearchResults.innerHTML = "";
    if (term.length < 2) {
      globalSearchStats.textContent = "En az 2 karakter yazın.";
      return;
    }
    const hits = [];
    for (let i = 0; i < workingData.length; i++) {
      const s = workingData[i];
      for (let j = 0; j < s.verses.length; j++) {
        const v = s.verses[j];
        if (v.text.toLocaleLowerCase("tr-TR").includes(term)) {
          hits.push({ surah: s, verse: v, idx: j });
          if (hits.length >= 60) break;
        }
      }
      if (hits.length >= 60) break;
    }
    globalSearchStats.textContent = hits.length >= 60 ? "İlk 60 eşleşme gösteriliyor." : `${hits.length} sonuç bulundu.`;
    const frag = document.createDocumentFragment();
    hits.forEach(({ surah, verse, idx }) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "search-hit-item";
      btn.innerHTML = `
        <div class="search-hit-ref">${surah.id}. ${surah.name} Sûresi • ${verse.verseNumber}. Âyet</div>
        <div class="search-hit-text"></div>
      `;
      btn.querySelector(".search-hit-text").textContent = verse.text;
      btn.addEventListener("click", () => {
        modalGlobalSearch.classList.add("hidden");
        activeSurahId = surah.id;
        verseFilter = "all";
        verseFilterSelect.value = "all";
        focusIdx = idx;
        renderSidebar();
        renderActiveSurah();
        if (viewMode === "list") {
          setTimeout(() => jumpToVerseNumber(verse.verseNumber), 50);
        }
      });
      frag.appendChild(btn);
    });
    globalSearchResults.appendChild(frag);
  }

  // ==================== DIFF MODAL ====================
  function openDiffModal() {
    const diffs = computeDiffEntries();
    diffList.innerHTML = "";
    diffSummaryText.textContent =
      diffs.length === 0
        ? "Henüz orijinal metinden farklı bir değişiklik yapılmadı."
        : `Toplam ${diffs.length} değişiklik tespit edildi.`;

    const frag = document.createDocumentFragment();
    diffs.forEach((d) => {
      const box = document.createElement("div");
      box.className = "diff-item";
      box.innerHTML = `
        <div class="diff-item-head">
          <span></span>
          <button type="button" class="btn-soft-sm">Âyete Git</button>
        </div>
        <div class="diff-old"><strong>Eski:</strong> <span></span></div>
        <div class="diff-new"><strong>Yeni:</strong> <span></span></div>
      `;
      box.querySelector(".diff-item-head span").textContent = d.label;
      box.querySelector(".diff-old span").textContent = d.oldText;
      box.querySelector(".diff-new span").textContent = d.newText;
      box.querySelector("button").addEventListener("click", () => {
        modalDiff.classList.add("hidden");
        activeSurahId = d.surahId;
        renderSidebar();
        renderActiveSurah();
        if (d.verseNumber) {
          setTimeout(() => jumpToVerseNumber(d.verseNumber), 50);
        }
      });
      frag.appendChild(box);
    });
    diffList.appendChild(frag);
    modalDiff.classList.remove("hidden");
  }

  // ==================== GITHUB API PUBLISH & FILE EXPORT ====================
  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function appendLog(msg) {
    publishLog.classList.remove("hidden");
    publishLog.innerHTML += `<div>${msg}</div>`;
  }

  async function publishFileToGithub({ owner, repo, branch, token, path, contentText, message }) {
    const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${path}`;
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
    };

    let sha = null;
    const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
    if (getRes.ok) {
      const info = await getRes.json();
      sha = info.sha;
    } else if (getRes.status !== 404) {
      const errTxt = await getRes.text();
      throw new Error(`${path} okunamadı (${getRes.status}): ${errTxt}`);
    }

    const body = {
      message,
      content: utf8ToBase64(contentText),
      branch,
    };
    if (sha) body.sha = sha;

    const putRes = await fetch(apiUrl, {
      method: "PUT",
      headers,
      body: JSON.stringify(body),
    });
    if (!putRes.ok) {
      const errTxt = await putRes.text();
      throw new Error(`${path} yüklenemedi (${putRes.status}): ${errTxt}`);
    }
    return await putRes.json();
  }

  async function handleGithubPublish() {
    const owner = ghOwnerInput.value.trim();
    const repo = ghRepoInput.value.trim();
    const branch = ghBranchInput.value.trim() || "main";
    const token = ghTokenInput.value.trim();
    const message = ghCommitMsgInput.value.trim() || "Yönetici panelinden manuel âyet güncellemesi";

    if (!owner || !repo || !token) {
      showToast("Lütfen GitHub kullanıcı adı, depo adı ve Token girin");
      return;
    }

    localStorage.setItem(LS_GH_KEY, JSON.stringify({ owner, repo, branch, token }));
    reindexAll();
    const exportData = buildExportData();

    const jsonStr = JSON.stringify(exportData, null, 2);
    const jsStr = `window.QURAN_DATA = ${JSON.stringify(exportData)};\n`;

    publishLog.innerHTML = "";
    btnPublishGithub.disabled = true;
    btnPublishGithub.textContent = "Yayınlanıyor...";

    try {
      appendLog("1/2: <strong>quran_data.json</strong> GitHub'a yükleniyor...");
      await publishFileToGithub({
        owner,
        repo,
        branch,
        token,
        path: "quran_data.json",
        contentText: jsonStr,
        message: `${message} (JSON)`,
      });

      appendLog("2/2: <strong>quran_data.js</strong> GitHub'a yükleniyor...");
      await publishFileToGithub({
        owner,
        repo,
        branch,
        token,
        path: "quran_data.js",
        contentText: jsStr,
        message: `${message} (JS)`,
      });

      appendLog("3/3: Android varlık kopyası güncelleniyor...");
      await publishFileToGithub({
        owner,
        repo,
        branch,
        token,
        path: "android-app/app/src/main/assets/quran_data.js",
        contentText: jsStr,
        message: `${message} (Android JS)`,
      });

      appendLog(
        `<strong>Tamamlandı!</strong> Değişiklikler GitHub'a işlendi. Canlı site (~30 saniye içinde): <a href="https://${owner}.github.io/${repo}/" target="_blank" rel="noopener">https://${owner}.github.io/${repo}/</a>`
      );
      showToast("Canlı siteye başarıyla yayınlandı!");
    } catch (err) {
      appendLog(`<span style="color:var(--danger);">Hata: ${err.message}</span>`);
      showToast("Yayınlama sırasında hata oluştu");
    } finally {
      btnPublishGithub.disabled = false;
      btnPublishGithub.textContent = "Canlı Siteye Yayınla (GitHub)";
    }
  }

  function downloadFile(filename, content, mime = "application/json;charset=utf-8") {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ==================== THEME & SIDEBAR MOBILE ====================
  function applyTheme(theme) {
    const t = theme === "dark" ? "dark" : "light";
    htmlEl.setAttribute("data-theme", t);
    metaThemeColor.setAttribute("content", t === "dark" ? "#0B1512" : "#FAF6EE");
    iconThemeMoon.classList.toggle("hidden", t === "dark");
    iconThemeSun.classList.toggle("hidden", t !== "dark");
  }

  function loadInitialTheme() {
    try {
      const raw = localStorage.getItem(LS_THEME_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.theme) applyTheme(parsed.theme);
      }
    } catch (e) {}
  }

  function closeMobileSidebar() {
    adminSidebar.classList.remove("open");
    sidebarBackdrop.classList.add("hidden");
  }

  // ==================== EVENTS ====================
  function bindEvents() {
    btnToggleSidebar.addEventListener("click", () => {
      const opening = !adminSidebar.classList.contains("open");
      adminSidebar.classList.toggle("open", opening);
      sidebarBackdrop.classList.toggle("hidden", !opening);
    });
    sidebarBackdrop.addEventListener("click", closeMobileSidebar);

    btnAdminTheme.addEventListener("click", () => {
      const next = htmlEl.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(next);
      try {
        const raw = localStorage.getItem(LS_THEME_KEY);
        const obj = raw ? JSON.parse(raw) : {};
        obj.theme = next;
        localStorage.setItem(LS_THEME_KEY, JSON.stringify(obj));
      } catch (e) {}
    });

    surahSearchInput.addEventListener("input", (e) => {
      sidebarQuery = e.target.value;
      renderSidebar();
    });

    sidebarFilterBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        sidebarFilterBtns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        sidebarFilter = btn.dataset.filter;
        renderSidebar();
      });
    });

    btnToggleIntro.addEventListener("click", () => {
      surahMetaPanel.classList.toggle("hidden");
    });

    [inputSurahName, inputSurahPeriod, inputSurahTotal, inputSurahIntro].forEach((el) => {
      el.addEventListener("input", () => {
        const s = getActiveSurah();
        if (!s) return;
        s.name = inputSurahName.value.trim() || s.name;
        s.revelationType = inputSurahPeriod.value;
        s.totalVerses = Math.max(1, Number(inputSurahTotal.value) || s.totalVerses);
        s.intro = inputSurahIntro.value;
        editorSurahTitle.textContent = `${s.id}. ${s.name} Sûresi`;
        editorSurahMeta.textContent = `${s.revelationType} Dönemi • ${s.totalVerses} Âyet • ${s.verses.length} Kart`;
        schedulePersist();
        renderSidebar();
      });
    });

    inputSurahIntro.addEventListener("focus", () => {
      lastFocusedTextarea = inputSurahIntro;
    });

    btnVerifyAllSurah.addEventListener("click", () => {
      const s = getActiveSurah();
      if (!s) return;
      const st = getSurahStats(s);
      const targetFlag = !st.allDone;
      s.verses.forEach((v) => setVerseVerified(s.id, v.verseNumber, targetFlag));
      schedulePersist(true);
      renderSidebar();
      renderActiveSurah();
      showToast(targetFlag ? `${s.name} Sûresi tamamen doğrulandı ✓` : `${s.name} Sûresi doğrulaması kaldırıldı`);
    });

    const setViewMode = (mode) => {
      viewMode = mode;
      btnModeList.classList.toggle("active", mode === "list");
      btnModeFocus.classList.toggle("active", mode === "focus");
      btnModeVerify.classList.toggle("active", mode === "verify");
      document.body.classList.toggle("is-verify-mode", mode === "verify");
      renderVersesWorkspace();
    };
    btnModeList.addEventListener("click", () => setViewMode("list"));
    btnModeFocus.addEventListener("click", () => setViewMode("focus"));
    btnModeVerify.addEventListener("click", () => setViewMode("verify"));
    btnHeaderVerifyTest.addEventListener("click", () => {
      const first = findNextUnverified(1);
      if (first) activeSurahId = first.surah.id;
      renderSidebar();
      renderActiveSurah();
      setViewMode("verify");
    });

    verseFilterSelect.addEventListener("change", (e) => {
      verseFilter = e.target.value;
      renderVersesWorkspace();
    });

    btnVerseJump.addEventListener("click", () => jumpToVerseNumber(verseJumpInput.value));
    verseJumpInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") jumpToVerseNumber(verseJumpInput.value);
    });

    charBtns.forEach((btn) => {
      btn.addEventListener("mousedown", (e) => e.preventDefault());
      btn.addEventListener("click", () => {
        if (!lastFocusedTextarea || !document.body.contains(lastFocusedTextarea)) {
          lastFocusedTextarea = versesWorkspace.querySelector(".verse-textarea");
        }
        insertAtCursor(lastFocusedTextarea, btn.dataset.char);
      });
    });

    btnAddVerseEnd.addEventListener("click", () => {
      const s = getActiveSurah();
      if (!s) return;
      const last = s.verses[s.verses.length - 1];
      const nums = last ? String(last.verseNumber).match(/\d+/g) : null;
      const nextNum = nums ? String(Number(nums[nums.length - 1]) + 1) : "1";
      s.verses.push({
        verseNumber: nextNum,
        text: "",
        index: s.verses.length + 1,
      });
      if (viewMode === "focus") focusIdx = s.verses.length - 1;
      schedulePersist(true);
      renderSidebar();
      renderActiveSurah();
      setTimeout(() => jumpToVerseNumber(nextNum), 40);
      showToast(`${nextNum}. âyet kartı eklendi`);
    });

    // Global Search Modal
    btnGlobalSearch.addEventListener("click", () => {
      modalGlobalSearch.classList.remove("hidden");
      setTimeout(() => globalSearchInput.focus(), 50);
    });
    btnCloseGlobalSearch.addEventListener("click", () => modalGlobalSearch.classList.add("hidden"));
    globalSearchInput.addEventListener("input", (e) => runGlobalSearch(e.target.value));

    // Preview Modal
    btnClosePreview.addEventListener("click", () => modalPreview.classList.add("hidden"));

    // Diff Modal
    btnOpenDiff.addEventListener("click", openDiffModal);
    btnCloseDiff.addEventListener("click", () => modalDiff.classList.add("hidden"));

    // Publish Modal
    btnOpenPublish.addEventListener("click", () => {
      publishLog.classList.add("hidden");
      modalPublish.classList.remove("hidden");
    });
    btnClosePublish.addEventListener("click", () => modalPublish.classList.add("hidden"));

    tabBtnGithub.addEventListener("click", () => {
      tabBtnGithub.classList.add("active");
      tabBtnFiles.classList.remove("active");
      tabPanelGithub.classList.remove("hidden");
      tabPanelFiles.classList.add("hidden");
    });
    tabBtnFiles.addEventListener("click", () => {
      tabBtnFiles.classList.add("active");
      tabBtnGithub.classList.remove("active");
      tabPanelFiles.classList.remove("hidden");
      tabPanelGithub.classList.add("hidden");
    });

    btnToggleToken.addEventListener("click", () => {
      const isPwd = ghTokenInput.type === "password";
      ghTokenInput.type = isPwd ? "text" : "password";
      btnToggleToken.textContent = isPwd ? "Gizle" : "Göster";
    });

    btnClearToken.addEventListener("click", () => {
      ghTokenInput.value = "";
      try {
        const raw = localStorage.getItem(LS_GH_KEY);
        if (raw) {
          const obj = JSON.parse(raw);
          delete obj.token;
          localStorage.setItem(LS_GH_KEY, JSON.stringify(obj));
        }
      } catch (e) {}
      showToast("Token tarayıcıdan temizlendi");
    });

    btnPublishGithub.addEventListener("click", handleGithubPublish);

    btnDownloadJs.addEventListener("click", () => {
      reindexAll();
      downloadFile("quran_data.js", `window.QURAN_DATA = ${JSON.stringify(buildExportData())};\n`, "application/javascript;charset=utf-8");
      showToast("quran_data.js indirildi");
    });

    btnDownloadJson.addEventListener("click", () => {
      reindexAll();
      downloadFile("quran_data.json", JSON.stringify(buildExportData(), null, 2));
      showToast("quran_data.json indirildi");
    });

    btnDownloadBackup.addEventListener("click", () => {
      reindexAll();
      const backup = {
        exportedAt: new Date().toISOString(),
        workingData,
        verifiedMap,
      };
      downloadFile(`rehberim-kuran-yedek-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(backup, null, 2));
      showToast("Tam yedek indirildi");
    });

    inputImportBackup.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (Array.isArray(parsed) && parsed.length === 114) {
            workingData = parsed;
          } else if (parsed && Array.isArray(parsed.workingData) && parsed.workingData.length === 114) {
            workingData = parsed.workingData;
            if (parsed.verifiedMap && typeof parsed.verifiedMap === "object") {
              verifiedMap = parsed.verifiedMap;
            }
          } else {
            throw new Error("Geçersiz dosya biçimi");
          }
          schedulePersist(true);
          renderSidebar();
          renderActiveSurah();
          showToast("Yedek başarıyla yüklendi!");
        } catch (err) {
          showToast("Dosya okunamadı: " + err.message);
        }
      };
      reader.readAsText(file, "utf-8");
      e.target.value = "";
    });

    btnResetAll.addEventListener("click", async () => {
      if (!confirm("Tarayıcıdaki tüm yerel düzenlemeler ve doğrulama işaretleri silinecek. Emin misiniz?")) return;
      workingData = deepClone(BASELINE_DATA);
      verifiedMap = Object.assign({}, PUBLISHED_VERIFIED);
      localStorage.removeItem(LS_OVERRIDES_KEY);
      localStorage.removeItem(LS_VERIFIED_KEY);
      await idbSet("workingData", workingData);
      await idbSet("verifiedMap", verifiedMap);
      renderSidebar();
      renderActiveSurah();
      modalPublish.classList.add("hidden");
      showToast("Tüm yerel düzenlemeler sıfırlandı");
    });

    [modalGlobalSearch, modalPreview, modalDiff, modalPublish].forEach((overlay) => {
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) overlay.classList.add("hidden");
      });
    });
  }

  // ==================== INIT ====================
  async function init() {
    loadInitialTheme();

    try {
      const savedGh = localStorage.getItem(LS_GH_KEY);
      if (savedGh) {
        const cfg = JSON.parse(savedGh);
        if (cfg.owner) ghOwnerInput.value = cfg.owner;
        if (cfg.repo) ghRepoInput.value = cfg.repo;
        if (cfg.branch) ghBranchInput.value = cfg.branch;
        if (cfg.token) ghTokenInput.value = cfg.token;
      }
    } catch (e) {}

    const storedWorking = await idbGet("workingData");
    const storedVerified = await idbGet("verifiedMap");

    if (Array.isArray(storedWorking) && storedWorking.length === 114) {
      workingData = storedWorking;
      workingData.forEach((s) => s.verses.forEach((v) => delete v.verified));
    } else {
      // Fallback to localStorage overrides if present
      try {
        const ovRaw = localStorage.getItem(LS_OVERRIDES_KEY);
        if (ovRaw) {
          const ovMap = JSON.parse(ovRaw);
          workingData = workingData.map((s) => (ovMap[s.id] ? ovMap[s.id] : s));
        }
      } catch (e) {}
    }

    if (storedVerified && typeof storedVerified === "object") {
      verifiedMap = storedVerified;
    } else {
      try {
        const verRaw = localStorage.getItem(LS_VERIFIED_KEY);
        if (verRaw) verifiedMap = JSON.parse(verRaw);
      } catch (e) {}
    }

    // Published verified verses count as verified unless explicitly un-verified locally
    Object.keys(PUBLISHED_VERIFIED).forEach((k) => {
      if (!(k in verifiedMap)) verifiedMap[k] = true;
    });

    bindEvents();
    renderSidebar();
    renderActiveSurah();
  }

  init();
})();
