(function () {
  "use strict";

  let SURAHS = window.QURAN_DATA || [];
  let HADISLER = window.HADIS_DATA || [];
  const STORAGE_KEY = "huzur_kuran_app_state_v1";

  // Default persistent state
  const state = {
    theme: "dark",
    fontSize: 22,
    fontFamily: "nunito",
    readingMode: "card",  // 'card' | 'list'
    dailyGoal: 10,        // 0 (hidden) | 5 | 10 | 20 | 30
    keepAwake: false,
    shareTheme: "emerald",
    shareFormat: "portrait",
    audioSpeed: 1.25,
    audioAutoAdvance: true,
    readSurahs: {},       // { [surahId]: true }
    readJuzs: {},         // { [juzNum]: true }
    surahProgress: {},    // { [surahId]: verseBlockIndex (0-based) }
    lastActiveSurah: null,
    lastHadisIndex: 0,    // 0-based index of last viewed hadith
    savedVerses: {},      // { [key]: { key, surahId, surahName, verseNumber, text, savedAt } }
    savedHadiths: {},     // { [id]: { id, title, mainTopic, subTopic, fullText, source, savedAt } }
    savedNotes: {},       // { [key]: { key, surahId, surahName, verseNumber, text, note, updatedAt } }
    dailyStats: {         // Local daily reading counter & gentle streak
      date: "",
      readVerseKeys: [],
      historyDays: {}
    },
    zikirmatik: {         // Synced dhikr counter, custom dhikrs, tesbihat & lifetime stats (v88)
      mode: "free",       // 'free' | 'tesbihat'
      selectedId: "estagfirullah",
      vibrate: true,
      sound: false,
      lifetimeTotal: 0,
      todayDate: "",
      todayTotal: 0,
      completedRounds: 0,
      customDhikrs: [],   // [{ id, text, note, createdAt }]
      tesbihat: { step: 0, counts: [0, 0, 0], completed: false },
      items: {},          // { [id]: { count, target, rounds, updatedAt } }
      updatedAt: 0
    },
    updatedAt: 0
  };

  const FONT_MAP = {
    nunito: "'Nunito', -apple-system, BlinkMacSystemFont, sans-serif",
    quicksand: "'Quicksand', -apple-system, BlinkMacSystemFont, sans-serif",
    literata: "'Literata', Georgia, serif"
  };

  // Load state from localStorage
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.theme === "dark" || parsed.theme === "light" || parsed.theme === "sepia") state.theme = parsed.theme;
        if (typeof parsed.fontSize === "number") state.fontSize = Math.min(32, Math.max(16, parsed.fontSize));
        if (parsed.fontFamily && FONT_MAP[parsed.fontFamily]) state.fontFamily = parsed.fontFamily;
        if (parsed.readingMode === "card" || parsed.readingMode === "list") state.readingMode = parsed.readingMode;
        if ([0, 5, 10, 20, 30].includes(parsed.dailyGoal)) state.dailyGoal = parsed.dailyGoal;
        if (typeof parsed.keepAwake === "boolean") state.keepAwake = parsed.keepAwake;
        if (parsed.shareTheme === "emerald" || parsed.shareTheme === "parchment" || parsed.shareTheme === "night") {
          state.shareTheme = parsed.shareTheme;
        }
        if (parsed.shareFormat === "square" || parsed.shareFormat === "portrait" || parsed.shareFormat === "story") {
          state.shareFormat = parsed.shareFormat;
        }
        if ([0.85, 1, 1.25].includes(parsed.audioSpeed)) state.audioSpeed = parsed.audioSpeed;
        if (typeof parsed.audioAutoAdvance === "boolean") state.audioAutoAdvance = parsed.audioAutoAdvance;
        if (parsed.readSurahs && typeof parsed.readSurahs === "object") state.readSurahs = parsed.readSurahs;
        if (parsed.readJuzs && typeof parsed.readJuzs === "object") state.readJuzs = parsed.readJuzs;
        if (parsed.surahProgress && typeof parsed.surahProgress === "object") state.surahProgress = parsed.surahProgress;
        if (parsed.lastActiveSurah) state.lastActiveSurah = parsed.lastActiveSurah;
        if (typeof parsed.lastHadisIndex === "number" && parsed.lastHadisIndex >= 0) {
          state.lastHadisIndex = Math.floor(parsed.lastHadisIndex);
        }
        if (parsed.savedVerses && typeof parsed.savedVerses === "object") state.savedVerses = parsed.savedVerses;
        if (parsed.savedHadiths && typeof parsed.savedHadiths === "object") state.savedHadiths = parsed.savedHadiths;
        if (parsed.savedNotes && typeof parsed.savedNotes === "object") state.savedNotes = parsed.savedNotes;
        if (parsed.dailyStats && typeof parsed.dailyStats === "object") {
          state.dailyStats = {
            date: typeof parsed.dailyStats.date === "string" ? parsed.dailyStats.date : "",
            readVerseKeys: Array.isArray(parsed.dailyStats.readVerseKeys) ? parsed.dailyStats.readVerseKeys : [],
            historyDays: parsed.dailyStats.historyDays && typeof parsed.dailyStats.historyDays === "object"
              ? parsed.dailyStats.historyDays
              : {}
          };
        }
        if (parsed.zikirmatik && typeof parsed.zikirmatik === "object") {
          state.zikirmatik = normalizeZikirState(parsed.zikirmatik);
        }
        if (typeof parsed.updatedAt === "number" && parsed.updatedAt > 0) {
          state.updatedAt = parsed.updatedAt;
        }
      }
    } catch (e) {
      console.warn("State yüklenemedi:", e);
    }
  }

  function saveState(options = {}) {
    try {
      if (!options.preserveUpdatedAt) {
        state.updatedAt = Date.now();
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      if (!options.skipCloudSync) {
        scheduleCloudSync();
      }
    } catch (e) {
      console.warn("State kaydedilemedi:", e);
    }
  }

  // Current UI navigation state
  let currentView = "home"; // 'home' | 'surahs' | 'reader' | 'hadis' | 'saved-verses' | 'saved-notes' | 'search'
  let viewHistory = [];
  let activeSurah = null;
  let activeVerseIdx = 0;
  let surahFilter = "all";
  let surahSearchQuery = "";
  let globalSearchQuery = "";
  let globalSearchResults = [];
  let globalSearchLimit = 40;
  let globalSearchTab = "verses"; // 'verses' | 'hadiths'
  let globalSearchTimer = null;
  let cachedSearchIndex = null;
  let cachedHadisSearchIndex = null;
  let readerObserver = null;
  let listObserver = null;
  let listBuiltSurahId = null;
  let activeTopicId = null;
  let activeTopicTab = "verses"; // 'verses' | 'hadiths'
  let modalTargetVerse = null; // { surah, verse, idx }

  // DOM Elements
  const htmlEl = document.documentElement;
  const metaThemeColor = document.getElementById("meta-theme-color");
  const btnBack = document.getElementById("btn-back");
  const btnBrandHome = document.getElementById("btn-brand-home");
  const btnOpenSearch = document.getElementById("btn-open-search");
  const drawerBtnSearch = document.getElementById("drawer-btn-search");
  const headerTitle = document.getElementById("header-title");
  const headerSubtitle = document.getElementById("header-subtitle");
  const btnJumpVerse = document.getElementById("btn-jump-verse");
  const readerModeToggle = document.getElementById("reader-mode-toggle");
  const btnModeCard = document.getElementById("btn-mode-card");
  const btnModeList = document.getElementById("btn-mode-list");
  const btnFocusMode = document.getElementById("btn-focus-mode");
  const btnExitFocusMode = document.getElementById("btn-exit-focus-mode");
  const tabBrowseSurahs = document.getElementById("tab-browse-surahs");
  const tabBrowseJuzs = document.getElementById("tab-browse-juzs");
  const filterTabAll = document.getElementById("filter-tab-all");
  const verseListView = document.getElementById("verse-list-view");
  const readerCounterPill = document.getElementById("reader-counter-pill");

  // Settings DOM
  const btnSettings = document.getElementById("btn-settings");
  const btnThemeLight = document.getElementById("btn-theme-light");
  const btnThemeDark = document.getElementById("btn-theme-dark");
  const btnThemeSepia = document.getElementById("btn-theme-sepia");
  const homeDailyVerseText = document.getElementById("home-daily-verse-text");
  const homeDailyVerseRef = document.getElementById("home-daily-verse-ref");
  const btnDailyVerseOpen = document.getElementById("btn-daily-verse-open");
  const btnDailyVerseShare = document.getElementById("btn-daily-verse-share");
  const heroResumeRowEl = document.getElementById("hero-resume-row");
  const hadisTopicSelect = document.getElementById("hadis-topic-select");
  const btnHadisJump = document.getElementById("btn-hadis-jump");
  const hadisJumpModal = document.getElementById("hadis-jump-modal");
  const btnCloseHadisJumpModal = document.getElementById("btn-close-hadis-jump-modal");
  const hadisJumpForm = document.getElementById("hadis-jump-form");
  const hadisJumpInput = document.getElementById("hadis-jump-input");
  const hadisJumpChips = document.querySelectorAll(".hadis-jump-chip");
  const btnFontDecrease = document.getElementById("btn-font-decrease");
  const btnFontIncrease = document.getElementById("btn-font-increase");
  const fontSizeSlider = document.getElementById("font-size-slider");
  const fontSizeLabel = document.getElementById("font-size-label");
  const fontFamilyBtns = document.querySelectorAll(".font-family-option");
  const dailyGoalBtns = document.querySelectorAll(".daily-goal-option");
  const dailyGoalStatusBadge = document.getElementById("daily-goal-status-badge");
  const btnHeroEditGoal = document.getElementById("btn-hero-edit-goal");
  const settingsDailyGoalField = document.getElementById("settings-daily-goal-field");
  const drawerVerseActions = document.getElementById("drawer-verse-actions");
  const drawerVerseBadge = document.getElementById("drawer-verse-badge");
  const drawerBtnShare = document.getElementById("drawer-btn-share");
  const drawerBtnSave = document.getElementById("drawer-btn-save");
  const drawerSaveTitle = document.getElementById("drawer-save-title");
  const drawerSaveSub = document.getElementById("drawer-save-sub");
  const drawerSaveIconWrap = document.getElementById("drawer-save-icon-wrap");
  const drawerBtnNote = document.getElementById("drawer-btn-note");
  const drawerNoteTitle = document.getElementById("drawer-note-title");
  const drawerNoteSub = document.getElementById("drawer-note-sub");
  const btnForceRefresh = document.getElementById("btn-force-refresh");
  const btnExportBackup = document.getElementById("btn-export-backup");
  const btnImportBackup = document.getElementById("btn-import-backup");
  const inputImportBackup = document.getElementById("input-import-backup");
  const cloudSignedOutBox = document.getElementById("cloud-signed-out-box");
  const cloudSignedInBox = document.getElementById("cloud-signed-in-box");
  const btnGoogleSignin = document.getElementById("btn-google-signin");
  const btnCloudSyncNow = document.getElementById("btn-cloud-sync-now");
  const btnGoogleSignout = document.getElementById("btn-google-signout");
  const cloudUserAvatar = document.getElementById("cloud-user-avatar");
  const cloudUserName = document.getElementById("cloud-user-name");
  const cloudUserEmail = document.getElementById("cloud-user-email");
  const cloudLastSyncText = document.getElementById("cloud-last-sync-text");
  const appVersionLabel = document.getElementById("app-version-label");
  const btnToggleKeepAwake = document.getElementById("btn-toggle-keep-awake");
  const keepAwakeDesc = document.getElementById("keep-awake-desc");
  const btnToggleDailyPush = document.getElementById("btn-toggle-daily-push");
  const dailyPushDesc = document.getElementById("daily-push-desc");
  const pushInviteBanner = document.getElementById("push-invite-banner");
  const btnEnablePushBanner = document.getElementById("btn-enable-push-banner");
  const btnDismissPushBanner = document.getElementById("btn-dismiss-push-banner");
  const pushPromptModal = document.getElementById("push-prompt-modal");
  const btnPushPromptAccept = document.getElementById("btn-push-prompt-accept");
  const btnPushPromptLater = document.getElementById("btn-push-prompt-later");
  const FALLBACK_VAPID_PUBLIC_KEY = "BCe7qmAJPs-9kAtvGqSrQyrULJ56OXRk0y4_Xpv8jhwITAMpw57EW5I2-cLqf83E76hEcwZP9M8gI2Oqxvo_UNg";
  const PUSH_BANNER_DISMISSED_KEY = "rk_push_banner_dismissed_v1";
  const PUSH_PROMPT_DISMISSED_DATE_KEY = "rk_push_prompt_dismissed_date_v1";
  const PUSH_PROMPT_STANDALONE_ASKED_KEY = "rk_push_prompt_standalone_asked_v1";
  let isPushSubscribed = false;
  let isPushBusy = false;
  let wakeLockSentinel = null;

  // Home DOM
  const homeProgressText = document.getElementById("home-progress-text");
  const homeProgressPercent = document.getElementById("home-progress-percent");
  const homeProgressFill = document.getElementById("home-progress-fill");
  const homeDailyText = document.getElementById("home-daily-text");
  const homeStreakBadge = document.getElementById("home-streak-badge");
  const btnHeroResume = document.getElementById("btn-hero-resume");
  const heroResumeLabel = document.getElementById("hero-resume-label");
  const heroResumeCta = document.getElementById("hero-resume-cta");
  const quickResumeTarget = document.getElementById("quick-resume-target");
  const menuTurkceKuran = document.getElementById("menu-turkce-kuran");
  const menuHadis = document.getElementById("menu-hadis");
  const menuTopics = document.getElementById("menu-topics");
  const menuSavedVerses = document.getElementById("menu-saved-verses");
  const topicsGrid = document.getElementById("topics-grid");
  const tabTopicVerses = document.getElementById("tab-topic-verses");
  const tabTopicHadiths = document.getElementById("tab-topic-hadiths");
  const topicDetailList = document.getElementById("topic-detail-list");
  const menuKuranCount = document.getElementById("menu-kuran-count");
  const menuHadisCount = document.getElementById("menu-hadis-count");
  const menuSavedCount = document.getElementById("menu-saved-count");

  // Surah List DOM
  const surahSearchInput = document.getElementById("surah-search-input");
  const surahListContainer = document.getElementById("surah-list-container");
  const filterTabs = document.querySelectorAll(".filter-tab");

  // Reader DOM
  const verseFeed = document.getElementById("verse-feed");
  const swipeHint = document.getElementById("swipe-hint");

  // Audio Player DOM & State
  const audioMiniBar = document.getElementById("audio-mini-bar");
  const btnAudioPlayPause = document.getElementById("btn-audio-play-pause");
  const iconAudioPlay = document.getElementById("icon-audio-play");
  const iconAudioPause = document.getElementById("icon-audio-pause");
  const audioTrackLabel = document.getElementById("audio-track-label");
  const audioTimeLabel = document.getElementById("audio-time-label");
  const audioProgressFill = document.getElementById("audio-progress-fill");
  const btnAudioSpeed = document.getElementById("btn-audio-speed");
  const btnAudioAuto = document.getElementById("btn-audio-auto");
  const btnAudioClose = document.getElementById("btn-audio-close");

  let audioManifest = { baseUrl: "audio", surahs: { "1": [1, 2, 3, 4] } };
  const quranAudio = new Audio();
  quranAudio.preload = "auto";
  let audioCurrentSurahId = null;
  let audioCurrentSlideIdx = -1;

  // Saved Views & Search DOM
  const savedVersesContainer = document.getElementById("saved-verses-container");
  const tabSavedVerses = document.getElementById("tab-saved-verses");
  const tabSavedHadiths = document.getElementById("tab-saved-hadiths");
  const tabSavedNotes = document.getElementById("tab-saved-notes");
  let activeSavedTab = "verses";
  let pendingHadisJumpId = null;
  const hadisFeed = document.getElementById("hadis-feed");
  const hadisSwipeHint = document.getElementById("hadis-swipe-hint");
  const btnArapcaBackHome = document.getElementById("btn-arapca-back-home");
  const globalSearchInput = document.getElementById("global-search-input");
  const btnClearGlobalSearch = document.getElementById("btn-clear-global-search");
  const searchStatusRow = document.getElementById("search-status-row");
  const searchStatusText = document.getElementById("search-status-text");
  const searchTabsBar = document.getElementById("search-tabs-bar");
  const tabSearchVerses = document.getElementById("tab-search-verses");
  const tabSearchHadiths = document.getElementById("tab-search-hadiths");
  const searchResultsContainer = document.getElementById("search-results-container");

  // Modals DOM
  const noteModal = document.getElementById("note-modal");
  const noteModalRef = document.getElementById("note-modal-ref");
  const noteModalVersePreview = document.getElementById("note-modal-verse-preview");
  const noteTextarea = document.getElementById("note-textarea");
  const btnCloseNoteModal = document.getElementById("btn-close-note-modal");
  const btnSaveNote = document.getElementById("btn-save-note");
  const btnDeleteNote = document.getElementById("btn-delete-note");

  const jumpModal = document.getElementById("jump-modal");
  const jumpModalSub = document.getElementById("jump-modal-sub");
  const jumpGrid = document.getElementById("jump-grid");
  const btnCloseJumpModal = document.getElementById("btn-close-jump-modal");

  const shareModal = document.getElementById("share-modal");
  const shareModalTitle = document.getElementById("share-modal-title");
  const shareModalSub = document.getElementById("share-modal-sub");
  const shareCanvas = document.getElementById("share-canvas");
  const btnCloseShareModal = document.getElementById("btn-close-share-modal");
  const btnNativeShare = document.getElementById("btn-native-share");
  const btnDownloadCard = document.getElementById("btn-download-card");
  const btnShareWhatsapp = document.getElementById("btn-share-whatsapp");
  const btnShareTwitter = document.getElementById("btn-share-twitter");
  const btnShareTelegram = document.getElementById("btn-share-telegram");
  const shareThemeBtns = document.querySelectorAll("[data-share-theme]");
  const shareFormatBtns = document.querySelectorAll("[data-share-format]");
  const btnCopyVerse = document.getElementById("btn-copy-verse");

  // PWA Install & Onboarding DOM
  const pwaInstallSection = document.getElementById("pwa-install-section");
  const btnHomeInstallSingle = document.getElementById("btn-home-install-single");
  const webviewInfoBar = document.getElementById("webview-info-bar");
  const mobileInstallPromptModal = document.getElementById("mobile-install-prompt-modal");
  const btnCloseMobileInstallPrompt = document.getElementById("btn-close-mobile-install-prompt");
  const btnMobileInstallPromptAccept = document.getElementById("btn-mobile-install-prompt-accept");
  const btnMobileInstallPromptLater = document.getElementById("btn-mobile-install-prompt-later");
  const onboardingInstallTitle = document.getElementById("onboarding-install-title");
  const onboardingInstallDesc = document.getElementById("onboarding-install-desc");
  const RK_ONBOARDING_KEY = "rk_onboarding_state";
  const ONBOARDING_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
  const ONBOARDING_MAX_DISMISS = 2;
  let onboardingPromptShownThisSession = false;
  const sessionReadVerseKeys = new Set();
  const sessionReadHadithIds = new Set();
  const installCardTitle = document.getElementById("install-card-title");
  const installCardDesc = document.getElementById("install-card-desc");
  const installGuideModal = document.getElementById("install-guide-modal");
  const installHeroBadge = document.getElementById("install-hero-badge");
  const installHeroSub = document.getElementById("install-hero-sub");
  const btnCloseInstallModal = document.getElementById("btn-close-install-modal");
  const tabInstallAndroid = document.getElementById("tab-install-android");
  const tabInstallIos = document.getElementById("tab-install-ios");
  const installPanelAndroid = document.getElementById("install-panel-android");
  const installPanelIos = document.getElementById("install-panel-ios");
  const installPanelDesktop = document.getElementById("install-panel-desktop");
  const installNativeWrap = document.getElementById("install-native-wrap");
  const installDesktopNativeWrap = document.getElementById("install-desktop-native-wrap");
  const btnNativeInstallTrigger = document.getElementById("btn-native-install-trigger");
  const btnNativeInstallDesktop = document.getElementById("btn-native-install-desktop");
  let deferredInstallPrompt = null;

  const toastEl = document.getElementById("toast");
  let toastTimer = null;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 2400);
  }

  function makeVerseKey(surahId, verseNumber) {
    return `${surahId}:${verseNumber}`;
  }

  function formatLowerRef(surahName, verseNumber) {
    return `(${surahName} Sûresi, ${verseNumber}. Âyet)`;
  }

  // Find the active resume surah (most recently read unread surah, else first unread in order 1..114)
  function getNextSurahToContinue() {
    if (state.lastActiveSurah && !state.readSurahs[state.lastActiveSurah]) {
      const lastObj = SURAHS.find((s) => s.id === state.lastActiveSurah);
      if (lastObj) return lastObj;
    }
    for (let i = 0; i < SURAHS.length; i++) {
      const s = SURAHS[i];
      if (!state.readSurahs[s.id]) {
        return s;
      }
    }
    return SURAHS[0];
  }

  // ==================== THEME & FONT SIZE ====================
  function applyTheme(theme) {
    const validTheme = theme === "light" || theme === "sepia" ? theme : "dark";
    state.theme = validTheme;
    htmlEl.setAttribute("data-theme", validTheme);
    if (metaThemeColor) {
      metaThemeColor.setAttribute(
        "content",
        validTheme === "dark" ? "#0B1512" : validTheme === "sepia" ? "#F4EAD5" : "#FAF6EE"
      );
    }
    if (window.AndroidNative && typeof window.AndroidNative.setStatusBarTheme === "function") {
      try {
        window.AndroidNative.setStatusBarTheme(validTheme === "dark");
      } catch (e) {}
    }
    if (btnThemeLight) btnThemeLight.classList.toggle("active", validTheme === "light");
    if (btnThemeDark) btnThemeDark.classList.toggle("active", validTheme === "dark");
    if (btnThemeSepia) btnThemeSepia.classList.toggle("active", validTheme === "sepia");
    saveState();
  }

  function applyFontFamily(fontKey) {
    const key = FONT_MAP[fontKey] ? fontKey : "nunito";
    state.fontFamily = key;
    htmlEl.style.setProperty("--verse-font-family", FONT_MAP[key]);
    fontFamilyBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.font === key);
    });
    saveState();
  }

  function enforceVerseFontConsistency() {
    const expectedPx = `${state.fontSize}px`;
    if (htmlEl.style.getPropertyValue("--verse-font-size") !== expectedPx) {
      htmlEl.style.setProperty("--verse-font-size", expectedPx);
    }
    if (!verseFeed) return;
    const verseTexts = verseFeed.querySelectorAll(".verse-turkish-text");
    verseTexts.forEach((el) => {
      if (el.style.fontSize) el.style.removeProperty("font-size");
      if (el.style.lineHeight) el.style.removeProperty("line-height");
    });
  }

  function applyFontSize(size) {
    const clamped = Math.min(32, Math.max(16, Number(size) || 22));
    state.fontSize = clamped;
    htmlEl.style.setProperty("--verse-font-size", `${clamped}px`);
    fontSizeSlider.value = String(clamped);
    fontSizeLabel.textContent = `${clamped} px`;
    saveState();
    enforceVerseFontConsistency();
  }

  function applyKeepAwakeUI() {
    if (!btnToggleKeepAwake) return;
    btnToggleKeepAwake.classList.toggle("is-on", !!state.keepAwake);
    btnToggleKeepAwake.setAttribute("aria-checked", state.keepAwake ? "true" : "false");
    if (keepAwakeDesc) {
      keepAwakeDesc.textContent = state.keepAwake
        ? (currentView === "reader" ? "Şu an okuma ekranında aktif" : "Sûre okurken ekran açık tutulur")
        : "Okurken ekranın kararmasını önler";
    }
  }

  async function syncWakeLock() {
    applyKeepAwakeUI();
    const shouldStayAwake = !!(state.keepAwake && currentView === "reader" && document.visibilityState === "visible");

    if (window.AndroidNative && typeof window.AndroidNative.setKeepScreenOn === "function") {
      try {
        window.AndroidNative.setKeepScreenOn(shouldStayAwake);
      } catch (e) {}
    }

    if (!("wakeLock" in navigator) || !navigator.wakeLock) return;

    if (shouldStayAwake) {
      if (wakeLockSentinel && !wakeLockSentinel.released) return;
      try {
        wakeLockSentinel = await navigator.wakeLock.request("screen");
        wakeLockSentinel.addEventListener("release", () => {
          wakeLockSentinel = null;
        });
      } catch (e) {
        wakeLockSentinel = null;
      }
    } else if (wakeLockSentinel) {
      try {
        await wakeLockSentinel.release();
      } catch (e) {}
      wakeLockSentinel = null;
    }
  }

  function syncDrawerVerseState() {
    if (!drawerVerseActions) return;
    const cameFromReader =
      currentView === "reader" ||
      (currentView === "settings" && viewHistory[viewHistory.length - 1] === "reader");
    if (cameFromReader && activeSurah && activeSurah.verses[activeVerseIdx]) {
      const verse = activeSurah.verses[activeVerseIdx];
      const vKey = makeVerseKey(activeSurah.id, verse.verseNumber);
      const isSaved = !!state.savedVerses[vKey];
      const existingNote = state.savedNotes[vKey];

      drawerVerseActions.classList.remove("hidden");
      drawerVerseBadge.textContent = `${activeSurah.name}, ${verse.verseNumber}`;

      drawerBtnSave.classList.toggle("active", isSaved);
      drawerSaveTitle.textContent = isSaved ? "Kaydedildi" : "Kaydet";
      if (drawerSaveSub) drawerSaveSub.textContent = isSaved ? "Kayıtlı" : "";
      const svg = drawerSaveIconWrap && drawerSaveIconWrap.querySelector("svg");
      if (svg) svg.setAttribute("fill", isSaved ? "currentColor" : "none");

      drawerBtnNote.classList.toggle("active", !!existingNote);
      drawerNoteTitle.textContent = existingNote ? "Notu Düzenle" : "Not Al";
      if (drawerNoteSub) drawerNoteSub.textContent = existingNote ? "Kayıtlı" : "";
    } else {
      drawerVerseActions.classList.add("hidden");
    }
  }

  function openSettingsPage() {
    if (currentView === "settings") {
      goBack(false);
      return;
    }
    navigateTo("settings");
  }

  // ==================== NAVIGATION & BROWSER HISTORY ====================
  let uiHistorySeq = 0;

  function initBrowserHistoryBase() {
    try {
      if (window.history && typeof window.history.replaceState === "function") {
        window.history.replaceState({ rkSeq: 0, view: "home" }, "");
        uiHistorySeq = 0;
      }
    } catch (e) {}
  }

  function pushUiHistoryStep(meta = {}) {
    try {
      if (window.history && typeof window.history.pushState === "function") {
        uiHistorySeq += 1;
        window.history.pushState(Object.assign({ rkSeq: uiHistorySeq, view: currentView }, meta), "");
      }
    } catch (e) {}
  }

  function popUiHistoryStep() {
    if (uiHistorySeq <= 0) return;
    uiHistorySeq = Math.max(0, uiHistorySeq - 1);
    try {
      if (
        window.history &&
        window.history.state &&
        typeof window.history.state.rkSeq === "number" &&
        window.history.state.rkSeq > uiHistorySeq
      ) {
        window.history.back();
      }
    } catch (e) {}
  }

  function navigateTo(viewName, pushHistory = true, options = {}) {
    const prevView = currentView;
    if (pushHistory && currentView !== viewName) {
      viewHistory.push(currentView);
      if (!options.reuseHistorySlot) {
        pushUiHistoryStep();
      }
    }
    currentView = viewName;

    document.querySelectorAll(".view").forEach((el) => {
      el.classList.toggle("active", el.id === `view-${viewName}`);
    });

    btnBack.classList.toggle("hidden", viewName === "home");
    const topBarEl = document.getElementById("top-bar");
    if (topBarEl) topBarEl.classList.toggle("is-reader-view", viewName === "reader");
    btnJumpVerse.classList.add("hidden");
    if (readerModeToggle) readerModeToggle.classList.toggle("hidden", viewName !== "reader");
    if (btnFocusMode) btnFocusMode.classList.toggle("hidden", viewName !== "reader");
    if (viewName !== "reader" && isFocusReadingMode) {
      exitFocusMode({ fromPopState: true });
    }
    if (btnOpenSearch) btnOpenSearch.classList.toggle("hidden", viewName === "search");
    btnSettings.classList.toggle("hidden", viewName === "settings");

    if (viewName === "home") {
      headerTitle.textContent = "Rehber Kur'an";
      headerSubtitle.textContent = "Türkçe Meal & Tefekkür";
      renderHomeStats();
      if (prevView && prevView !== "home" && prevView !== "settings") {
        setTimeout(() => evaluateOnboardingPrompt("home-return"), 420);
      }
    } else if (viewName === "surahs") {
      headerTitle.textContent = "Sûreler (1 - 114)";
      const nextS = getNextSurahToContinue();
      headerSubtitle.textContent = nextS ? `Sıradaki: ${nextS.id}. ${nextS.name} Sûresi` : "Tüm Sûreler";
      renderSurahList(true);
    } else if (viewName === "reader" && activeSurah) {
      headerTitle.textContent = `${activeSurah.id}. ${activeSurah.name} Sûresi`;
      headerSubtitle.textContent = `${activeSurah.revelationType} Dönemi • ${activeSurah.totalVerses} Âyet`;
    } else if (viewName === "hadis") {
      headerTitle.textContent = "Türkçe Hadis";
      headerSubtitle.textContent = `${HADISLER.length} Hadis-i Şerif`;
      renderHadisView();
    } else if (viewName === "topics") {
      headerTitle.textContent = "Konular & Tefekkür";
      headerSubtitle.textContent = "Ruh hâline ve konuya göre âyet & hadisler";
      renderTopicsView();
    } else if (viewName === "topic-detail") {
      const topicObj = CURATED_TOPICS.find((t) => t.id === activeTopicId) || CURATED_TOPICS[0];
      if (topicObj) {
        headerTitle.textContent = topicObj.title;
        headerSubtitle.textContent = topicObj.subtitle;
      }
      renderTopicDetailView();
    } else if (viewName === "zikirmatik") {
      headerTitle.textContent = "Zikirmatik";
      headerSubtitle.textContent = "Tesbih, Hedef ve İlerleme Takibi";
      renderZikirmatikView();
    } else if (viewName === "calendar") {
      headerTitle.textContent = "Dinî Günler & Hicrî Takvim";
      headerSubtitle.textContent = "Hicrî Tarih ve Mübarek Günler";
      renderCalendarView();
      syncDailyPushState();
    } else if (viewName === "achievements") {
      headerTitle.textContent = "Başarılar";
      headerSubtitle.textContent = "Günlük Hedef, Genel ve Zikir İlerlemesi";
      renderAchievementsView();
    } else if (viewName === "saved-verses") {
      const vCount = Object.keys(state.savedVerses).length;
      const hCount = Object.keys(state.savedHadiths).length;
      const nCount = Object.keys(state.savedNotes).length;
      headerTitle.textContent = "Kaydedilenler";
      headerSubtitle.textContent = `${vCount} Âyet • ${hCount} Hadis • ${nCount} Not`;
      renderSavedVerses();
    } else if (viewName === "search") {
      headerTitle.textContent = "Âyet / Kelime Ara";
      headerSubtitle.textContent = "Kur’an Meâli ve Hadislerde Arama";
      renderSearchView();
    } else if (viewName === "settings") {
      headerTitle.textContent = "Ayarlar";
      headerSubtitle.textContent = "Görünüm ve Okuma Tercihleri";
      syncDrawerVerseState();
      applyKeepAwakeUI();
      applyDailyGoalUI();
      updateSettingsAchievementsSummary();
      renderCloudAuthUI();
      syncDailyPushState();
    }

    if (viewName !== "reader") {
      stopVerseAudio(true);
    }

    syncWakeLock();
  }

  function navigateHomeFromLogo() {
    if (noteModal && !noteModal.classList.contains("hidden")) closeNoteModal({ fromPopState: true });
    if (shareModal && !shareModal.classList.contains("hidden")) closeShareModal({ fromPopState: true });
    if (jumpModal && !jumpModal.classList.contains("hidden")) closeJumpModal({ fromPopState: true });
    if (hadisJumpModal && !hadisJumpModal.classList.contains("hidden")) closeHadisJumpModal({ fromPopState: true });
    if (installGuideModal && !installGuideModal.classList.contains("hidden")) closeInstallModal({ fromPopState: true });
    if (mobileInstallPromptModal && !mobileInstallPromptModal.classList.contains("hidden")) closeMobileInstallPrompt({ fromPopState: true });
    if (pushPromptModal && !pushPromptModal.classList.contains("hidden")) closePushPromptModal({ fromPopState: true });
    if (isFocusReadingMode) exitFocusMode({ fromPopState: true });

    if (currentView === "home") {
      const homeScrollEl = document.querySelector("#view-home .home-scroll");
      if (homeScrollEl && typeof homeScrollEl.scrollTo === "function") {
        homeScrollEl.scrollTo({ top: 0, behavior: "smooth" });
      }
      if (typeof window.scrollTo === "function") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }

    viewHistory = [];
    navigateTo("home", false);
    initBrowserHistoryBase();
  }

  function goBack(fromPopState = false) {
    if (viewHistory.length > 0) {
      const prev = viewHistory.pop();
      navigateTo(prev, false);
    } else {
      navigateTo("home", false);
    }
    if (!fromPopState) {
      popUiHistoryStep();
    }
  }

  // ==================== ACCESSIBLE MODAL FOCUS MANAGER ====================
  let activeFocusModal = null;
  let lastFocusedBeforeModal = null;
  const MODAL_FOCUSABLE_SELECTOR =
    'button:not([disabled]):not(.hidden), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function getModalFocusables(modalEl) {
    if (!modalEl) return [];
    return Array.from(modalEl.querySelectorAll(MODAL_FOCUSABLE_SELECTOR)).filter((el) => {
      if (el.closest(".hidden")) return false;
      const st = window.getComputedStyle(el);
      return st.display !== "none" && st.visibility !== "hidden";
    });
  }

  function activateModalFocus(modalEl, preferredEl) {
    if (!modalEl) return;
    if (!activeFocusModal) {
      lastFocusedBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    activeFocusModal = modalEl;
    setTimeout(() => {
      if (activeFocusModal !== modalEl || modalEl.classList.contains("hidden")) return;
      if (preferredEl && typeof preferredEl.focus === "function") {
        preferredEl.focus({ preventScroll: true });
        return;
      }
      const focusables = getModalFocusables(modalEl);
      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true });
      }
    }, 60);
  }

  function releaseModalFocus(modalEl) {
    if (activeFocusModal && modalEl && activeFocusModal !== modalEl) return;
    activeFocusModal = null;
    const prev = lastFocusedBeforeModal;
    lastFocusedBeforeModal = null;
    if (prev && document.contains(prev) && typeof prev.focus === "function") {
      try {
        prev.focus({ preventScroll: true });
      } catch (e) {}
    }
  }

  function handleHardwareOrBrowserBack(fromPopState = false) {
    if (!noteModal.classList.contains("hidden")) {
      closeNoteModal({ fromPopState });
      return true;
    }
    if (!shareModal.classList.contains("hidden")) {
      closeShareModal({ fromPopState });
      return true;
    }
    if (!jumpModal.classList.contains("hidden")) {
      closeJumpModal({ fromPopState });
      return true;
    }
    if (hadisJumpModal && !hadisJumpModal.classList.contains("hidden")) {
      closeHadisJumpModal({ fromPopState });
      return true;
    }
    if (installGuideModal && !installGuideModal.classList.contains("hidden")) {
      closeInstallModal({ fromPopState });
      return true;
    }
    if (mobileInstallPromptModal && !mobileInstallPromptModal.classList.contains("hidden")) {
      dismissMobileInstallPrompt({ fromPopState });
      return true;
    }
    if (pushPromptModal && !pushPromptModal.classList.contains("hidden")) {
      dismissPushPromptForToday({ fromPopState });
      return true;
    }
    if (isFocusReadingMode) {
      exitFocusMode({ fromPopState });
      return true;
    }
    if (currentView !== "home") {
      goBack(fromPopState);
      return true;
    }
    return false;
  }

  window.__handleAndroidBack = function () {
    return handleHardwareOrBrowserBack(false);
  };

  // ==================== DAILY MOTIVATION STATS ====================
  function getLocalDateKey(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function ensureTodayDailyStats() {
    if (!state.dailyStats || typeof state.dailyStats !== "object") {
      state.dailyStats = { date: "", readVerseKeys: [], historyDays: {} };
    }
    if (!state.dailyStats.historyDays || typeof state.dailyStats.historyDays !== "object") {
      state.dailyStats.historyDays = {};
    }
    if (!Array.isArray(state.dailyStats.readVerseKeys)) {
      state.dailyStats.readVerseKeys = [];
    }
    const todayKey = getLocalDateKey();
    if (state.dailyStats.date !== todayKey) {
      if (state.dailyStats.date && state.dailyStats.readVerseKeys.length > 0) {
        state.dailyStats.historyDays[state.dailyStats.date] = state.dailyStats.readVerseKeys.length;
      }
      state.dailyStats.date = todayKey;
      state.dailyStats.readVerseKeys = [];
      const keys = Object.keys(state.dailyStats.historyDays).sort();
      if (keys.length > 45) {
        keys.slice(0, keys.length - 45).forEach((oldKey) => {
          delete state.dailyStats.historyDays[oldKey];
        });
      }
    }
    return todayKey;
  }

  function recordVerseReadToday(surah, verse) {
    if (!surah || !verse) return;
    const todayKey = ensureTodayDailyStats();
    const key = makeVerseKey(surah.id, verse.verseNumber);
    if (!state.dailyStats.readVerseKeys.includes(key)) {
      state.dailyStats.readVerseKeys.push(key);
      state.dailyStats.historyDays[todayKey] = state.dailyStats.readVerseKeys.length;
      saveState();
    }
  }

  function getReadingStreak() {
    const todayKey = ensureTodayDailyStats();
    const todayCount = state.dailyStats.readVerseKeys.length;
    const cursor = new Date();
    if (todayCount === 0) {
      cursor.setDate(cursor.getDate() - 1);
    }
    let streak = 0;
    for (let i = 0; i < 60; i++) {
      const k = getLocalDateKey(cursor);
      const count = k === todayKey ? todayCount : (state.dailyStats.historyDays[k] || 0);
      if (count > 0) {
        streak++;
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  }

  // ==================== GENTLE DAILY READING GOAL ====================
  function applyDailyGoalUI() {
    const goal = [0, 5, 10, 20, 30].includes(state.dailyGoal) ? state.dailyGoal : 10;
    state.dailyGoal = goal;
    dailyGoalBtns.forEach((btn) => {
      const val = Number(btn.dataset.goal);
      const isActive = val === goal;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", isActive ? "true" : "false");
    });
    if (dailyGoalStatusBadge) {
      dailyGoalStatusBadge.textContent = goal > 0 ? `${goal} Âyet` : "Gizli";
    }
  }

  function setDailyGoal(goalVal) {
    const parsed = Number(goalVal);
    if (![0, 5, 10, 20, 30].includes(parsed)) return;
    state.dailyGoal = parsed;
    saveState();
    applyDailyGoalUI();
    renderHomeStats();
    showToast(parsed > 0 ? `Günlük hedef ${parsed} âyet olarak güncellendi` : "Günlük hedef gizlendi");
  }

  function openDailyGoalSettings() {
    navigateTo("settings");
    setTimeout(() => {
      if (settingsDailyGoalField && typeof settingsDailyGoalField.scrollIntoView === "function") {
        settingsDailyGoalField.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 120);
  }

  // ==================== DAILY VERSE (GÜNÜN ÂYETİ — DETERMINISTIC BY DATE) ====================
  const DAILY_VERSE_POOL = [
    [13, "28"], [94, "5"], [94, "6"], [2, "152"], [2, "153"], [2, "201"], [3, "139"], [3, "173"],
    [3, "200"], [4, "147"], [6, "17"], [6, "162"], [7, "56"], [7, "199"], [8, "46"], [9, "51"],
    [10, "57"], [10, "62"], [11, "90"], [11, "115"], [12, "86"], [12, "87"], [14, "7"], [14, "40"],
    [16, "90"], [16, "97"], [16, "125"], [16, "128"], [17, "82"], [18, "10"], [20, "25"], [20, "46"],
    [20, "114"], [21, "107"], [23, "118"], [25, "63"], [25, "74"], [26, "80"], [27, "62"], [28, "24"],
    [29, "2"], [29, "69"], [31, "17"], [31, "18"], [33, "41"], [35, "2"], [39, "53"], [40, "60"],
    [41, "30"], [41, "34"], [42, "30"], [42, "40"], [42, "43"], [48, "4"], [49, "10"], [50, "16"],
    [51, "58"], [53, "39"], [55, "60"], [59, "18"], [64, "11"], [65, "3"], [67, "2"], [73, "8"],
    [73, "9"], [87, "14, 15"], [93, "3"], [93, "4"], [93, "5"], [99, "7"], [103, "1, 2"]
  ];

  function resolveDailyVerseByPair(pair) {
    if (!pair || !SURAHS.length) return null;
    const [sid, vNum] = pair;
    const surah = SURAHS.find((s) => s.id === sid);
    if (!surah || !Array.isArray(surah.verses)) return null;
    const idx = surah.verses.findIndex((v) => String(v.verseNumber) === String(vNum));
    if (idx < 0) return null;
    return { surah, verse: surah.verses[idx], verseIdx: idx };
  }

  function getTodayDailyVerse() {
    const now = new Date();
    const daySerial = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
    const poolIdx = ((daySerial % DAILY_VERSE_POOL.length) + DAILY_VERSE_POOL.length) % DAILY_VERSE_POOL.length;
    return resolveDailyVerseByPair(DAILY_VERSE_POOL[poolIdx]) || resolveDailyVerseByPair(DAILY_VERSE_POOL[0]);
  }

  window.__DAILY_VERSE_POOL = DAILY_VERSE_POOL;
  window.__resolveDailyVerse = resolveDailyVerseByPair;

  let activeDailyVerse = null;

  function renderDailyVerseHero() {
    const dv = getTodayDailyVerse();
    activeDailyVerse = dv;
    if (!dv) return;
    if (homeDailyVerseText) {
      homeDailyVerseText.textContent = `“${dv.verse.text}”`;
    }
    if (homeDailyVerseRef) {
      homeDailyVerseRef.textContent = `${dv.surah.name} Sûresi, ${dv.verse.verseNumber}. Âyet`;
    }
  }

  // ==================== HOME VIEW ====================
  function renderHomeStats() {
    if (!SURAHS.length) {
      if (homeProgressText) homeProgressText.textContent = "Âyetler doğrulama aşamasındadır";
      if (homeProgressPercent) homeProgressPercent.textContent = "";
      if (homeProgressFill) homeProgressFill.style.width = "0%";
      menuKuranCount.textContent = "Doğrulama aşamasında";
      menuSavedCount.textContent = `${Object.keys(state.savedVerses).length} Âyet • ${Object.keys(state.savedHadiths).length} Hadis • ${Object.keys(state.savedNotes).length} Not`;
      return;
    }
    renderDailyVerseHero();
    const readCount = Object.keys(state.readSurahs).filter((k) => state.readSurahs[k]).length;
    const pct = Math.round((readCount / 114) * 100);
    if (homeProgressText) homeProgressText.textContent = `Okunan: ${readCount} / 114 Sûre`;
    if (homeProgressPercent) homeProgressPercent.textContent = `%${pct}`;
    if (homeProgressFill) homeProgressFill.style.width = `${pct}%`;

    ensureTodayDailyStats();
    const todayCount = state.dailyStats.readVerseKeys.length;
    const streak = getReadingStreak();
    const goal = [0, 5, 10, 20, 30].includes(state.dailyGoal) ? state.dailyGoal : 10;
    const goalReached = goal > 0 && todayCount >= goal;

    if (homeDailyText) {
      homeDailyText.classList.toggle("goal-reached", goalReached);
      if (goal > 0) {
        homeDailyText.textContent = goalReached
          ? `Bugün ${todayCount} / ${goal} âyet • Bugünkü hedefine ulaştın ✓`
          : `Bugün ${todayCount} / ${goal} âyet`;
      } else {
        homeDailyText.textContent = todayCount > 0
          ? `Bugün ${todayCount} âyet okudun`
          : "Bugün henüz âyet okunmadı";
      }
    }
    if (homeStreakBadge) {
      if (streak >= 2) {
        homeStreakBadge.textContent = `✦ ${streak} gün üst üste`;
      } else if (goalReached) {
        homeStreakBadge.textContent = "Tebrikler ✦";
      } else if (todayCount >= 10) {
        homeStreakBadge.textContent = "Maşallah ✦";
      } else if (todayCount > 0) {
        homeStreakBadge.textContent = "Devam et";
      } else if (streak === 1) {
        homeStreakBadge.textContent = "Dün aktifdin";
      } else {
        homeStreakBadge.textContent = "Huzurlu bir başlangıç yap";
      }
    }

    const nextSurah = getNextSurahToContinue();

    // Quick resume banner if user has a surah in progress or read any surah
    const resumeSurah = nextSurah || SURAHS[0];
    const resumeIdx = state.surahProgress[resumeSurah.id] || 0;
    const hasProgress = resumeIdx > 0 || readCount > 0;
    if (hasProgress && resumeSurah) {
      const vObj = resumeSurah.verses[resumeIdx] || resumeSurah.verses[0];
      if (heroResumeLabel) heroResumeLabel.textContent = "Kaldığın Yerden Devam Et";
      if (quickResumeTarget) quickResumeTarget.textContent = `${resumeSurah.id}. ${resumeSurah.name} • ${vObj.verseNumber}. Âyet`;
      if (heroResumeCta) {
        const span = heroResumeCta.querySelector("span");
        if (span) span.textContent = "Devam Et";
      }
      if (heroResumeRowEl) heroResumeRowEl.onclick = () => openSurahReader(resumeSurah.id);
    } else {
      const firstSurah = SURAHS[0];
      if (heroResumeLabel) heroResumeLabel.textContent = "Kur'an Okumaya Başla";
      if (quickResumeTarget) {
        quickResumeTarget.textContent = firstSurah
          ? `${firstSurah.id}. ${firstSurah.name} • 1. Âyet`
          : "1. Fâtiha • 1. Âyet";
      }
      if (heroResumeCta) {
        const span = heroResumeCta.querySelector("span");
        if (span) span.textContent = "Başla";
      }
      if (heroResumeRowEl) heroResumeRowEl.onclick = () => openSurahReader(firstSurah ? firstSurah.id : 1);
    }

    menuKuranCount.textContent = `${readCount}/114 Sûre Okundu`;
    if (menuHadisCount) {
      const totalHadisLabel = HADISLER.length.toLocaleString("tr-TR");
      if (state.lastHadisIndex > 0 && state.lastHadisIndex < HADISLER.length) {
        menuHadisCount.textContent = `${totalHadisLabel} Hadis • Kaldığın: ${state.lastHadisIndex + 1}. Hadis`;
      } else {
        menuHadisCount.textContent = `${totalHadisLabel} Hadis-i Şerif`;
      }
    }
    menuSavedCount.textContent = `${Object.keys(state.savedVerses).length} Âyet • ${Object.keys(state.savedHadiths).length} Hadis • ${Object.keys(state.savedNotes).length} Not`;
    updateHomeZikirSubtitle();
    updateHomeCalendarSubtitle();
  }

  // ==================== v88: ZIKIRMATIK PRO (CUSTOM, TESBIHAT, SOUND, ROUNDS, MEANINGS) ====================
  const ZIKIR_LIST = [
    { id: "estagfirullah", text: "Estağfirullah", note: "Allah'tan bağışlanma dilerim." },
    { id: "la-ilahe-illallah", text: "Lâ ilâhe illallah", note: "Allah'tan başka ilâh yoktur." },
    { id: "allahu-ekber", text: "Allahu Ekber", note: "Allah en büyüktür." },
    { id: "estagfirullah-el-azim", text: "Estağfirullah el-azîm ve etûbü ileyh", note: "Yüce Allah'tan bağışlanma diler ve O'na tevbe ederim." },
    { id: "subhanallahi-ve-bihamdihi", text: "Sübhanallahi ve bihamdihi", note: "Allah'ı hamdiyle birlikte tüm noksanlıklardan tenzih ederim." },
    { id: "subhanallahi-el-azim", text: "Sübhanallahi ve bihamdihi sübhanallahi’l-azîm", note: "Allah'ı hamdiyle tenzih ederim; yüce Allah tüm noksanlıklardan uzaktır." },
    { id: "allahumme-salli-seyyidina", text: "Allahümme salli alâ seyyidinâ Muhammedin ve alâ âli seyyidinâ Muhammed", note: "Allah'ım! Efendimiz Muhammed'e ve âline salât ve rahmet eyle." },
    { id: "la-havle", text: "Lâ havle ve lâ kuvvete illâ billâh", note: "Güç ve kuvvet ancak Allah'ın yardımıyladır." },
    { id: "hasbunallahu", text: "Hasbünallahu ve ni’mel-vekîl", note: "Allah bize yeter, O ne güzel vekildir." },
    { id: "la-ilahe-illa-ente", text: "Lâ ilâhe illâ ente sübhâneke innî küntü minez-zâlimîn", note: "Senden başka ilâh yoktur; Seni tenzih ederim, gerçekten ben zalimlerden oldum." },
    { id: "ya-latif", text: "Yâ Latîf", note: "İncelik, lütuf ve kolaylık dilemek için." },
    { id: "ya-rezzak", text: "Yâ Rezzâk", note: "Helal rızık ve bereket niyetiyle." },
    { id: "ya-safi", text: "Yâ Şâfî", note: "Maddi ve manevi şifa istemek için." },
    { id: "ya-vedud", text: "Yâ Vedûd", note: "Sevgi, muhabbet ve kalp yumuşaklığı için." },
    { id: "ya-fettah", text: "Yâ Fettâh", note: "Kapalı kapıların ve hayırlı işlerin açılması niyetiyle." },
    { id: "ya-hayy-ya-kayyum", text: "Yâ Hayy yâ Kayyûm", note: "Diri ve her şeyi ayakta tutan Allah’a sığınmak için." },
    { id: "sallallahu-ala-muhammed", text: "Sallallâhü alâ Muhammed", note: "Allah'ın salât ve rahmeti Muhammed'in üzerine olsun." },
    { id: "allahumme-salli-ala-muhammed", text: "Allahümme salli alâ Muhammed", note: "Allah'ım, Muhammed'e salât ve rahmet eyle." },
    { id: "la-ilahe-illallahu-halimul-kerim", text: "La ilahe illallahü halimül kerim la ilahe illallahül aliyyül azim", note: "Halîm ve Kerîm olan Allah'tan başka ilâh yoktur; Yüce ve Azîm olan Allah'tan başka ilâh yoktur." }
  ];

  const TESBIHAT_STEPS = [
    { text: "Sübhânallah", note: "Allah tüm noksanlıklardan uzaktır.", target: 33 },
    { text: "Elhamdülillâh", note: "Hamd Allah'a mahsustur.", target: 33 },
    { text: "Allahu Ekber", note: "Allah en büyüktür.", target: 33 }
  ];

  let zikirAudioCtx = null;
  function playZikirBeadSound(type = "tap") {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!zikirAudioCtx) zikirAudioCtx = new AudioCtx();
      if (zikirAudioCtx.state === "suspended") zikirAudioCtx.resume();
      const now = zikirAudioCtx.currentTime;
      if (type === "complete") {
        [523.25, 659.25].forEach((freq, idx) => {
          const osc = zikirAudioCtx.createOscillator();
          const gain = zikirAudioCtx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now + idx * 0.08);
          gain.gain.setValueAtTime(0.001, now + idx * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.08 + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.08 + 0.24);
          osc.connect(gain);
          gain.connect(zikirAudioCtx.destination);
          osc.start(now + idx * 0.08);
          osc.stop(now + idx * 0.08 + 0.25);
        });
      } else {
        const osc = zikirAudioCtx.createOscillator();
        const gain = zikirAudioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.026);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.09, now + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.03);
        osc.connect(gain);
        gain.connect(zikirAudioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.032);
      }
    } catch (e) {}
  }

  function normalizeZikirState(raw) {
    const out = {
      mode: "free",
      selectedId: ZIKIR_LIST[0].id,
      vibrate: true,
      sound: false,
      lifetimeTotal: 0,
      todayDate: "",
      todayTotal: 0,
      completedRounds: 0,
      customDhikrs: [],
      tesbihat: { step: 0, counts: [0, 0, 0], completed: false },
      items: {},
      updatedAt: 0
    };
    if (!raw || typeof raw !== "object") return out;
    if (raw.mode === "free" || raw.mode === "tesbihat") out.mode = raw.mode;
    if (typeof raw.vibrate === "boolean") out.vibrate = raw.vibrate;
    if (typeof raw.sound === "boolean") out.sound = raw.sound;
    if (typeof raw.lifetimeTotal === "number" && raw.lifetimeTotal >= 0) out.lifetimeTotal = Math.floor(raw.lifetimeTotal);
    if (typeof raw.todayDate === "string") out.todayDate = raw.todayDate;
    if (typeof raw.todayTotal === "number" && raw.todayTotal >= 0) out.todayTotal = Math.floor(raw.todayTotal);
    if (typeof raw.completedRounds === "number" && raw.completedRounds >= 0) out.completedRounds = Math.floor(raw.completedRounds);
    if (typeof raw.updatedAt === "number" && raw.updatedAt > 0) out.updatedAt = raw.updatedAt;
    if (Array.isArray(raw.customDhikrs)) {
      const seen = new Set();
      raw.customDhikrs.forEach((c) => {
        if (!c || typeof c !== "object") return;
        const id = typeof c.id === "string" && c.id.startsWith("custom-") ? c.id : "";
        const text = typeof c.text === "string" ? c.text.trim().slice(0, 140) : "";
        const note = typeof c.note === "string" ? c.note.trim().slice(0, 180) : "";
        if (!id || !text || seen.has(id)) return;
        seen.add(id);
        out.customDhikrs.push({ id, text, note, createdAt: Number(c.createdAt) || 0, isCustom: true });
      });
    }
    if (raw.tesbihat && typeof raw.tesbihat === "object") {
      const st = Math.min(2, Math.max(0, Math.floor(Number(raw.tesbihat.step) || 0)));
      const rawC = Array.isArray(raw.tesbihat.counts) ? raw.tesbihat.counts : [0, 0, 0];
      const counts = [0, 1, 2].map((i) => Math.min(33, Math.max(0, Math.floor(Number(rawC[i]) || 0))));
      out.tesbihat = { step: st, counts, completed: !!raw.tesbihat.completed };
    }
    if (raw.items && typeof raw.items === "object" && !Array.isArray(raw.items)) {
      Object.keys(raw.items).forEach((id) => {
        const entry = raw.items[id];
        if (!entry || typeof entry !== "object") return;
        const count = Math.max(0, Math.floor(Number(entry.count) || 0));
        const rawTarget = Math.floor(Number(entry.target) || 0);
        const target = rawTarget > 0 ? Math.min(1000000, rawTarget) : 0;
        let rounds = Math.max(0, Math.floor(Number(entry.rounds) || 0));
        let totalCount = Math.max(count, Math.floor(Number(entry.totalCount) || 0));
        const updatedAt = typeof entry.updatedAt === "number" && entry.updatedAt > 0 ? entry.updatedAt : 0;
        // Auto-clear any previously completed dhikr so Zikirmatik stays fresh; history remains in Başarılar
        if (target > 0 && count >= target) {
          if (rounds === 0) rounds = 1;
          out.items[id] = { count: 0, target: 0, rounds, totalCount, updatedAt };
        } else {
          out.items[id] = { count, target, rounds, totalCount, updatedAt };
        }
      });
    }
    const allIds = new Set([...ZIKIR_LIST.map((z) => z.id), ...out.customDhikrs.map((c) => c.id)]);
    if (typeof raw.selectedId === "string" && allIds.has(raw.selectedId)) {
      out.selectedId = raw.selectedId;
    }
    // Migrate pre-v88 counts into lifetimeTotal if lifetimeTotal is 0
    const sumCurrent = Object.values(out.items).reduce((acc, it) => acc + Math.max(it.count || 0, it.totalCount || 0), 0);
    if (out.lifetimeTotal < sumCurrent) out.lifetimeTotal = sumCurrent;
    const sumRounds = Object.values(out.items).reduce((acc, it) => acc + (it.rounds || 0), 0);
    if (out.completedRounds < sumRounds) out.completedRounds = sumRounds;
    return out;
  }

  function ensureZikirState() {
    if (!state.zikirmatik || typeof state.zikirmatik !== "object") {
      state.zikirmatik = normalizeZikirState(null);
    }
    const zs = state.zikirmatik;
    if (!zs.items || typeof zs.items !== "object") zs.items = {};
    if (!Array.isArray(zs.customDhikrs)) zs.customDhikrs = [];
    if (!zs.tesbihat || typeof zs.tesbihat !== "object") zs.tesbihat = { step: 0, counts: [0, 0, 0], completed: false };
    const today = getTodayDateStamp();
    if (zs.todayDate !== today) {
      zs.todayDate = today;
      zs.todayTotal = 0;
    }
    return zs;
  }

  function getAllZikirItems() {
    const zs = ensureZikirState();
    return [...ZIKIR_LIST, ...zs.customDhikrs];
  }

  function getZikirEntry(id) {
    const zs = ensureZikirState();
    if (!zs.items[id]) {
      zs.items[id] = { count: 0, target: 0, rounds: 0, totalCount: 0, updatedAt: 0 };
    }
    if (typeof zs.items[id].rounds !== "number") zs.items[id].rounds = 0;
    if (typeof zs.items[id].totalCount !== "number") zs.items[id].totalCount = zs.items[id].count || 0;
    if (typeof zs.items[id].target !== "number" || zs.items[id].target < 0) zs.items[id].target = 0;
    return zs.items[id];
  }

  function getActiveZikirObj() {
    const zs = ensureZikirState();
    const all = getAllZikirItems();
    return all.find((z) => z.id === zs.selectedId) || all[0];
  }

  function updateHomeZikirSubtitle() {
    const el = document.getElementById("menu-zikir-count");
    if (!el) return;
    const zs = ensureZikirState();
    if (zs.mode === "tesbihat") {
      const tSum = zs.tesbihat.counts.reduce((a, b) => a + b, 0);
      if (tSum > 0) {
        el.textContent = `Namaz Tesbihatı • ${tSum} / 99`;
        return;
      }
    }
    const zObj = getActiveZikirObj();
    const entry = getZikirEntry(zObj.id);
    if (entry.count > 0 && entry.target > 0) {
      const pct = Math.min(100, Math.round((entry.count / entry.target) * 100));
      const shortTitle = zObj.text.length > 26 ? zObj.text.slice(0, 25).trim() + "…" : zObj.text;
      el.textContent = `${shortTitle} • ${entry.count.toLocaleString("tr-TR")} / ${entry.target.toLocaleString("tr-TR")} (%${pct})`;
    } else if (zs.todayTotal > 0) {
      el.textContent = `Bugün ${zs.todayTotal.toLocaleString("tr-TR")} zikir çekildi`;
    } else {
      el.textContent = "Tesbih, hedef ve ilerleme takibi";
    }
  }

  let zikirCompleteResetTimer = null;
  let zikirPendingResetId = null;

  function flushPendingZikirReset(skipRender = false) {
    if (zikirCompleteResetTimer) {
      clearTimeout(zikirCompleteResetTimer);
      zikirCompleteResetTimer = null;
    }
    const zs = ensureZikirState();
    let changed = false;
    if (zikirPendingResetId === "__tesbihat__") {
      zs.tesbihat = { step: 0, counts: [0, 0, 0], completed: false };
      changed = true;
    } else if (zikirPendingResetId) {
      const entry = zs.items[zikirPendingResetId];
      if (entry && entry.target > 0 && entry.count >= entry.target) {
        entry.count = 0;
        entry.target = 0;
        entry.updatedAt = Date.now();
        changed = true;
      }
    }
    zikirPendingResetId = null;
    if (changed) {
      zs.updatedAt = Date.now();
      saveState();
      updateHomeZikirSubtitle();
      if (!skipRender && currentView === "zikirmatik") renderZikirmatikView();
    }
  }

  function renderZikirmatikView() {
    const zs = ensureZikirState();
    const isTesbihat = zs.mode === "tesbihat";

    const tabFree = document.getElementById("tab-zikir-free");
    const tabTesbihat = document.getElementById("tab-zikir-tesbihat");
    const tesbihatStepsEl = document.getElementById("tesbihat-steps");
    const listSection = document.getElementById("zikir-list-section");
    const targetToggleBtn = document.getElementById("btn-zikir-target-toggle");
    const targetPanel = document.getElementById("zikir-target-panel");
    const activeBadgeEl = document.getElementById("zikir-active-badge");
    const roundPillEl = document.getElementById("zikir-round-pill");
    const completePill = document.getElementById("zikir-complete-pill");
    const titleEl = document.getElementById("zikir-active-title");
    const noteEl = document.getElementById("zikir-active-note");
    const fracEl = document.getElementById("zikir-progress-fraction");
    const pctEl = document.getElementById("zikir-progress-percent");
    const barEl = document.getElementById("zikir-progress-bar");
    const fillEl = document.getElementById("zikir-progress-fill");
    const tapCountEl = document.getElementById("zikir-tap-count");
    const tapBtnEl = document.getElementById("btn-zikir-tap");
    const tapHintEl = tapBtnEl ? tapBtnEl.querySelector(".zikir-tap-hint") : null;
    const targetBtnLabel = document.getElementById("zikir-target-btn-label");
    const vibrateBtn = document.getElementById("btn-zikir-vibrate");
    const vibrateLabel = document.getElementById("zikir-vibrate-label");
    const soundBtn = document.getElementById("btn-zikir-sound");
    const soundLabel = document.getElementById("zikir-sound-label");
    const resetLabel = document.getElementById("zikir-reset-label");

    if (tabFree) {
      tabFree.classList.toggle("active", !isTesbihat);
      tabFree.setAttribute("aria-selected", String(!isTesbihat));
    }
    if (tabTesbihat) {
      tabTesbihat.classList.toggle("active", isTesbihat);
      tabTesbihat.setAttribute("aria-selected", String(isTesbihat));
    }
    if (tesbihatStepsEl) tesbihatStepsEl.classList.toggle("hidden", !isTesbihat);
    if (listSection) listSection.classList.toggle("hidden", isTesbihat);
    if (targetToggleBtn) targetToggleBtn.classList.toggle("hidden", isTesbihat);
    if (isTesbihat && targetPanel) targetPanel.classList.add("hidden");

    if (vibrateBtn) {
      vibrateBtn.classList.toggle("active", !!zs.vibrate);
      vibrateBtn.setAttribute("aria-pressed", String(!!zs.vibrate));
    }
    if (vibrateLabel) vibrateLabel.textContent = zs.vibrate ? "Titreşim Açık" : "Titreşim Kapalı";
    if (soundBtn) {
      soundBtn.classList.toggle("active", !!zs.sound);
      soundBtn.setAttribute("aria-pressed", String(!!zs.sound));
    }
    if (soundLabel) soundLabel.textContent = zs.sound ? "Ses Açık" : "Ses Kapalı";

    if (isTesbihat) {
      const tb = zs.tesbihat;
      const stepIdx = Math.min(2, Math.max(0, tb.step));
      const stepInfo = TESBIHAT_STEPS[stepIdx];
      const stepCount = tb.counts[stepIdx] || 0;
      const totalDone = tb.counts.reduce((a, b) => a + b, 0);
      const pct = Math.min(100, Math.round((totalDone / 99) * 100));
      const isDone = !!tb.completed || totalDone >= 99;

      for (let i = 0; i < 3; i++) {
        const cEl = document.getElementById(`tesbihat-step-count-${i}`);
        if (cEl) cEl.textContent = `${tb.counts[i] || 0}/33`;
        const box = tesbihatStepsEl ? tesbihatStepsEl.querySelector(`[data-step="${i}"]`) : null;
        if (box) {
          box.classList.toggle("active", !isDone && i === stepIdx);
          box.classList.toggle("done", (tb.counts[i] || 0) >= 33);
        }
      }

      if (activeBadgeEl) activeBadgeEl.textContent = isDone ? "Namaz Tesbihatı" : `${stepIdx + 1}. Adım / 3`;
      if (roundPillEl) roundPillEl.classList.add("hidden");
      if (completePill) {
        completePill.textContent = "Tesbihat Tamamlandı ✓";
        completePill.classList.toggle("hidden", !isDone);
      }
      if (titleEl) titleEl.textContent = isDone ? "Namaz Tesbihatı Tamamlandı" : stepInfo.text;
      if (noteEl) {
        noteEl.textContent = isDone ? "33 Sübhânallah • 33 Elhamdülillâh • 33 Allahu Ekber" : stepInfo.note;
        noteEl.classList.remove("hidden");
      }
      if (fracEl) fracEl.textContent = `${totalDone} / 99`;
      if (pctEl) pctEl.textContent = `%${pct}`;
      if (barEl) barEl.setAttribute("aria-valuenow", String(pct));
      if (fillEl) fillEl.style.width = `${pct}%`;
      if (tapCountEl) tapCountEl.textContent = isDone ? "99" : String(stepCount);
      if (tapBtnEl) {
        tapBtnEl.classList.remove("needs-target");
        tapBtnEl.classList.toggle("is-complete", isDone);
      }
      if (tapHintEl) tapHintEl.textContent = isDone ? "Tesbihat Tamamlandı ✓" : `${stepCount} / 33 • +1 Dokun`;
      if (resetLabel) resetLabel.textContent = isDone ? "Yeni Tesbihat" : "Sıfırla";
      return;
    }

    // Free Dhikr Mode
    const zObj = getActiveZikirObj();
    const entry = getZikirEntry(zObj.id);
    const isShowingJustCompleted = zikirPendingResetId === zObj.id && entry.target > 0 && entry.count >= entry.target;
    if (!isShowingJustCompleted && entry.target > 0 && entry.count >= entry.target) {
      entry.count = 0;
      entry.target = 0;
    }
    const hasTarget = entry.target > 0;
    const pct = hasTarget ? Math.min(100, Math.round((entry.count / entry.target) * 100)) : 0;

    if (activeBadgeEl) activeBadgeEl.textContent = zObj.isCustom ? "Özel Zikir" : "Aktif Zikir";
    if (roundPillEl) roundPillEl.classList.add("hidden");
    if (completePill) {
      completePill.textContent = "Tamamlandı ✓";
      completePill.classList.toggle("hidden", !isShowingJustCompleted);
    }
    if (titleEl) titleEl.textContent = zObj.text;
    if (noteEl) {
      noteEl.textContent = zObj.note || "";
      noteEl.classList.toggle("hidden", !zObj.note);
    }
    if (fracEl) {
      fracEl.textContent = hasTarget
        ? `${entry.count.toLocaleString("tr-TR")} / ${entry.target.toLocaleString("tr-TR")}`
        : "Hedef Seçilmedi";
    }
    if (pctEl) pctEl.textContent = hasTarget ? `%${pct}` : "—";
    if (barEl) barEl.setAttribute("aria-valuenow", String(pct));
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (tapCountEl) tapCountEl.textContent = hasTarget ? entry.count.toLocaleString("tr-TR") : "Hedef Seç";
    if (tapBtnEl) {
      tapBtnEl.classList.toggle("is-complete", isShowingJustCompleted);
      tapBtnEl.classList.toggle("needs-target", !hasTarget);
    }
    if (tapHintEl) {
      tapHintEl.textContent = !hasTarget
        ? "Başlamak için aşağıdan hedef seçin"
        : isShowingJustCompleted
          ? "Tamamlandı ✓"
          : "+1 Dokun";
    }
    if (targetBtnLabel) {
      targetBtnLabel.textContent = hasTarget ? `Hedef: ${entry.target.toLocaleString("tr-TR")}` : "Hedef Seç";
    }
    if (targetPanel && !hasTarget) {
      targetPanel.classList.remove("hidden");
      if (targetToggleBtn) targetToggleBtn.setAttribute("aria-expanded", "true");
    }
    const targetPanelTitle = targetPanel ? targetPanel.querySelector(".zikir-target-panel-title") : null;
    if (targetPanelTitle) {
      targetPanelTitle.textContent = hasTarget ? "Hedef Sayısı Seçin" : "Zikre Başlamak İçin Hedef Seçin";
    }
    if (resetLabel) resetLabel.textContent = "Sıfırla";

    document.querySelectorAll("#zikir-target-presets .zikir-preset-btn").forEach((btn) => {
      btn.classList.toggle("active", hasTarget && Number(btn.dataset.target) === entry.target);
    });

    const allItems = getAllZikirItems();
    const listCountBadge = document.getElementById("zikir-list-count-badge");
    const listContainer = document.getElementById("zikir-list-container");
    if (listCountBadge) listCountBadge.textContent = `${allItems.length} Zikir`;

    if (listContainer) {
      listContainer.innerHTML = "";
      const frag = document.createDocumentFragment();
      allItems.forEach((item) => {
        const row = document.createElement("div");
        row.className = `zikir-list-item${item.id === zObj.id ? " active" : ""}`;
        row.dataset.zikirId = item.id;
        row.setAttribute("role", "button");
        row.setAttribute("tabindex", "0");

        const main = document.createElement("span");
        main.className = "zikir-list-item-main";
        const t = document.createElement("span");
        t.className = "zikir-list-item-title";
        t.textContent = item.text;
        if (item.isCustom) {
          const cb = document.createElement("span");
          cb.className = "zikir-custom-badge";
          cb.textContent = "Özel";
          t.appendChild(cb);
        }
        main.appendChild(t);
        if (item.note) {
          const n = document.createElement("span");
          n.className = "zikir-list-item-note";
          n.textContent = item.note;
          main.appendChild(n);
        }

        row.appendChild(main);
        if (item.isCustom) {
          const right = document.createElement("span");
          right.className = "zikir-list-item-right";
          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "zikir-delete-btn";
          delBtn.title = "Özel zikri sil";
          delBtn.setAttribute("aria-label", `${item.text} zikrini sil`);
          delBtn.textContent = "×";
          delBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            deleteCustomZikir(item.id);
          });
          right.appendChild(delBtn);
          row.appendChild(right);
        }

        const selectThis = () => {
          flushPendingZikirReset(true);
          const zState = ensureZikirState();
          zState.selectedId = item.id;
          zState.updatedAt = Date.now();
          saveState();
          renderZikirmatikView();
          updateHomeZikirSubtitle();
          const scrollEl = document.querySelector("#view-zikirmatik .zikir-view-scroll");
          if (scrollEl) scrollEl.scrollTo({ top: 0, behavior: "smooth" });
        };
        row.addEventListener("click", selectThis);
        row.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            selectThis();
          }
        });
        frag.appendChild(row);
      });
      listContainer.appendChild(frag);
    }
  }

  function addCustomZikir(rawTitle, rawNote, rawTarget) {
    const text = String(rawTitle || "").trim().slice(0, 140);
    const note = String(rawNote || "").trim().slice(0, 180);
    const parsedTarget = Math.floor(Number(rawTarget) || 0);
    const target = parsedTarget > 0 ? Math.min(1000000, parsedTarget) : 0;
    if (!text) {
      showToast("Lütfen zikir metnini yazın");
      return false;
    }
    const zs = ensureZikirState();
    const now = Date.now();
    const id = `custom-${now}-${Math.random().toString(36).slice(2, 6)}`;
    zs.customDhikrs.push({ id, text, note, createdAt: now, isCustom: true });
    zs.items[id] = { count: 0, target, rounds: 0, updatedAt: now };
    zs.selectedId = id;
    zs.updatedAt = now;
    saveState();
    renderZikirmatikView();
    updateHomeZikirSubtitle();
    showToast("Özel zikir eklendi");
    return true;
  }

  function deleteCustomZikir(id) {
    const zs = ensureZikirState();
    zs.customDhikrs = zs.customDhikrs.filter((c) => c.id !== id);
    delete zs.items[id];
    if (zs.selectedId === id) {
      zs.selectedId = ZIKIR_LIST[0].id;
    }
    zs.updatedAt = Date.now();
    saveState();
    renderZikirmatikView();
    updateHomeZikirSubtitle();
    showToast("Özel zikir silindi");
  }

  function setZikirTarget(newTarget) {
    const clean = Math.min(1000000, Math.max(1, Math.floor(Number(newTarget) || 0)));
    if (!clean) {
      showToast("Lütfen 1 ile 1.000.000 arasında geçerli bir hedef girin");
      return;
    }
    const zObj = getActiveZikirObj();
    const entry = getZikirEntry(zObj.id);
    const now = Date.now();
    entry.target = clean;
    entry.updatedAt = now;
    ensureZikirState().updatedAt = now;
    saveState();
    renderZikirmatikView();
    updateHomeZikirSubtitle();
    const panel = document.getElementById("zikir-target-panel");
    const toggleBtn = document.getElementById("btn-zikir-target-toggle");
    if (panel) panel.classList.add("hidden");
    if (toggleBtn) toggleBtn.setAttribute("aria-expanded", "false");
    showToast(`Hedef ${clean.toLocaleString("tr-TR")} olarak ayarlandı`);
  }

  function triggerZikirFeedback(isMilestone) {
    const zs = ensureZikirState();
    const tapBtn = document.getElementById("btn-zikir-tap");
    if (tapBtn) {
      tapBtn.classList.add("is-tapped");
      setTimeout(() => tapBtn.classList.remove("is-tapped"), 110);
    }
    if (zs.vibrate && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(isMilestone ? [38, 55, 38] : 16);
      } catch (e) {}
    }
    if (zs.sound) {
      playZikirBeadSound(isMilestone ? "complete" : "tap");
    }
  }

  function incrementActiveZikir() {
    const zs = ensureZikirState();
    const now = Date.now();

    if (zs.mode === "tesbihat") {
      const tb = zs.tesbihat;
      if (tb.completed || tb.counts.reduce((a, b) => a + b, 0) >= 99) {
        showToast("Namaz tesbihatı tamamlandı! Yeni tesbihat için 'Yeni Tesbihat' butonuna basın.");
        return;
      }
      const stepIdx = Math.min(2, Math.max(0, tb.step));
      tb.counts[stepIdx] = Math.min(33, (tb.counts[stepIdx] || 0) + 1);
      zs.lifetimeTotal += 1;
      zs.todayTotal += 1;
      zs.updatedAt = now;

      let milestone = false;
      let toastMsg = "";
      if (tb.counts[stepIdx] >= 33) {
        milestone = true;
        if (stepIdx < 2) {
          tb.step = stepIdx + 1;
          toastMsg = `33 ${TESBIHAT_STEPS[stepIdx].text} tamamlandı → ${TESBIHAT_STEPS[tb.step].text}`;
        } else {
          tb.completed = true;
          zs.completedRounds += 1;
          toastMsg = "Namaz tesbihatı (99/99) tamamlandı! Başarılar'a kaydedildi, Allah kabul etsin.";
          if (zikirCompleteResetTimer) clearTimeout(zikirCompleteResetTimer);
          zikirPendingResetId = "__tesbihat__";
          zikirCompleteResetTimer = setTimeout(() => flushPendingZikirReset(false), 3000);
        }
      }
      triggerZikirFeedback(milestone);
      saveState();
      renderZikirmatikView();
      updateHomeZikirSubtitle();
      if (toastMsg) showToast(toastMsg);
      return;
    }

    const zObj = getActiveZikirObj();
    const entry = getZikirEntry(zObj.id);
    if (entry.target <= 0) {
      const panel = document.getElementById("zikir-target-panel");
      if (panel) {
        panel.classList.remove("hidden");
        panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      showToast("Zikre başlamak için önce bir hedef seçin");
      return;
    }
    if (entry.count >= entry.target) {
      if (zikirPendingResetId === zObj.id) return;
      showToast(`Hedefe (${entry.target.toLocaleString("tr-TR")}) ulaştınız! Devam etmek için hedefi artırın veya sıfırlayın.`);
      return;
    }
    const prevCount = entry.count;
    const activeTarget = entry.target;
    const nextCount = Math.min(activeTarget, prevCount + 1);
    entry.count = nextCount;
    entry.totalCount = (entry.totalCount || 0) + 1;
    entry.updatedAt = now;
    zs.lifetimeTotal += 1;
    zs.todayTotal += 1;
    zs.updatedAt = now;

    const justCompleted = nextCount >= activeTarget;
    if (justCompleted) {
      entry.rounds = (entry.rounds || 0) + 1;
      zs.completedRounds += 1;
      // Show completed state for 3 seconds, then automatically reset active screen
      if (zikirCompleteResetTimer) clearTimeout(zikirCompleteResetTimer);
      zikirPendingResetId = zObj.id;
      zikirCompleteResetTimer = setTimeout(() => flushPendingZikirReset(false), 3000);
    }

    triggerZikirFeedback(justCompleted);
    saveState();
    renderZikirmatikView();
    updateHomeZikirSubtitle();

    if (justCompleted) {
      showToast(`${zObj.text} (${activeTarget.toLocaleString("tr-TR")}) tamamlandı! Başarılar'a kaydedildi, Allah kabul etsin.`);
    }
  }

  function bindZikirmatikEvents() {
    const menuZikir = document.getElementById("menu-zikirmatik");
    if (menuZikir) {
      menuZikir.addEventListener("click", () => navigateTo("zikirmatik"));
    }

    const tabFree = document.getElementById("tab-zikir-free");
    const tabTesbihat = document.getElementById("tab-zikir-tesbihat");
    if (tabFree) {
      tabFree.addEventListener("click", () => {
        const zs = ensureZikirState();
        zs.mode = "free";
        zs.updatedAt = Date.now();
        saveState();
        renderZikirmatikView();
        updateHomeZikirSubtitle();
      });
    }
    if (tabTesbihat) {
      tabTesbihat.addEventListener("click", () => {
        const zs = ensureZikirState();
        zs.mode = "tesbihat";
        zs.updatedAt = Date.now();
        saveState();
        renderZikirmatikView();
        updateHomeZikirSubtitle();
      });
    }

    const tapBtn = document.getElementById("btn-zikir-tap");
    if (tapBtn) {
      tapBtn.addEventListener("click", () => incrementActiveZikir());
    }

    const undoBtn = document.getElementById("btn-zikir-undo");
    if (undoBtn) {
      undoBtn.addEventListener("click", () => {
        const zs = ensureZikirState();
        const now = Date.now();
        if (zs.mode === "tesbihat") {
          const tb = zs.tesbihat;
          let stepIdx = Math.min(2, Math.max(0, tb.step));
          if (tb.counts[stepIdx] <= 0 && stepIdx > 0) {
            stepIdx -= 1;
            tb.step = stepIdx;
          }
          if (tb.counts[stepIdx] <= 0) return;
          tb.counts[stepIdx] -= 1;
          tb.completed = false;
          if (zs.lifetimeTotal > 0) zs.lifetimeTotal -= 1;
          if (zs.todayTotal > 0) zs.todayTotal -= 1;
          zs.updatedAt = now;
          saveState();
          renderZikirmatikView();
          updateHomeZikirSubtitle();
          return;
        }
        const zObj = getActiveZikirObj();
        const entry = getZikirEntry(zObj.id);
        if (entry.count <= 0) return;
        entry.count -= 1;
        entry.updatedAt = now;
        if (zs.lifetimeTotal > 0) zs.lifetimeTotal -= 1;
        if (zs.todayTotal > 0) zs.todayTotal -= 1;
        zs.updatedAt = now;
        saveState();
        renderZikirmatikView();
        updateHomeZikirSubtitle();
      });
    }

    const targetToggle = document.getElementById("btn-zikir-target-toggle");
    const targetPanel = document.getElementById("zikir-target-panel");
    if (targetToggle && targetPanel) {
      targetToggle.addEventListener("click", () => {
        const willShow = targetPanel.classList.contains("hidden");
        targetPanel.classList.toggle("hidden", !willShow);
        targetToggle.setAttribute("aria-expanded", String(willShow));
      });
    }

    document.querySelectorAll("#zikir-target-presets .zikir-preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => setZikirTarget(btn.dataset.target));
    });

    const customInput = document.getElementById("zikir-custom-target-input");
    const customApply = document.getElementById("btn-zikir-custom-target-apply");
    if (customApply && customInput) {
      customApply.addEventListener("click", () => {
        setZikirTarget(customInput.value);
        customInput.value = "";
      });
      customInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          setZikirTarget(customInput.value);
          customInput.value = "";
        }
      });
    }

    const vibrateBtn = document.getElementById("btn-zikir-vibrate");
    if (vibrateBtn) {
      vibrateBtn.addEventListener("click", () => {
        const zs = ensureZikirState();
        zs.vibrate = !zs.vibrate;
        zs.updatedAt = Date.now();
        saveState();
        renderZikirmatikView();
      });
    }

    const soundBtn = document.getElementById("btn-zikir-sound");
    if (soundBtn) {
      soundBtn.addEventListener("click", () => {
        const zs = ensureZikirState();
        zs.sound = !zs.sound;
        zs.updatedAt = Date.now();
        if (zs.sound) playZikirBeadSound("tap");
        saveState();
        renderZikirmatikView();
      });
    }

    const resetBtn = document.getElementById("btn-zikir-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        const zs = ensureZikirState();
        const now = Date.now();
        if (zs.mode === "tesbihat") {
          zs.tesbihat = { step: 0, counts: [0, 0, 0], completed: false };
          zs.updatedAt = now;
          saveState();
          renderZikirmatikView();
          updateHomeZikirSubtitle();
          showToast("Namaz tesbihatı sıfırlandı (toplam zikirleriniz Başarılar'da korunur)");
          return;
        }
        const zObj = getActiveZikirObj();
        const entry = getZikirEntry(zObj.id);
        if (entry.count === 0) {
          showToast("Sayaç zaten 0");
          return;
        }
        entry.count = 0;
        entry.updatedAt = now;
        zs.updatedAt = now;
        saveState();
        renderZikirmatikView();
        updateHomeZikirSubtitle();
        showToast("Sayaç sıfırlandı (toplam zikirleriniz Başarılar'da korunur)");
      });
    }

    // Custom Dhikr Form
    const addToggle = document.getElementById("btn-zikir-add-toggle");
    const customForm = document.getElementById("zikir-custom-form");
    const customTitleInp = document.getElementById("zikir-custom-title-input");
    const customNoteInp = document.getElementById("zikir-custom-note-input");
    const customTargetInp = document.getElementById("zikir-custom-form-target");
    const customSaveBtn = document.getElementById("btn-zikir-custom-save");

    if (addToggle && customForm) {
      addToggle.addEventListener("click", () => {
        const willOpen = customForm.classList.contains("hidden");
        customForm.classList.toggle("hidden", !willOpen);
        addToggle.setAttribute("aria-expanded", String(willOpen));
        if (willOpen && customTitleInp) customTitleInp.focus();
      });
    }
    if (customSaveBtn && customTitleInp) {
      customSaveBtn.addEventListener("click", () => {
        const ok = addCustomZikir(
          customTitleInp.value,
          customNoteInp ? customNoteInp.value : "",
          customTargetInp ? customTargetInp.value : 33
        );
        if (ok) {
          customTitleInp.value = "";
          if (customNoteInp) customNoteInp.value = "";
          if (customTargetInp) customTargetInp.value = "33";
          if (customForm) customForm.classList.add("hidden");
          if (addToggle) addToggle.setAttribute("aria-expanded", "false");
        }
      });
    }

    const btnOpenAch = document.getElementById("btn-open-achievements");
    if (btnOpenAch) {
      btnOpenAch.addEventListener("click", () => navigateTo("achievements"));
    }
    const btnAchEditGoal = document.getElementById("btn-ach-edit-goal");
    if (btnAchEditGoal) {
      btnAchEditGoal.addEventListener("click", () => {
        navigateTo("settings");
        setTimeout(() => {
          const goalEl = document.getElementById("settings-daily-goal-section") || document.querySelector(".daily-goal-pills");
          if (goalEl) goalEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 120);
      });
    }
    const btnAchGoZikir = document.getElementById("btn-ach-go-zikir");
    if (btnAchGoZikir) {
      btnAchGoZikir.addEventListener("click", () => navigateTo("zikirmatik"));
    }

    bindCalendarEvents();
  }

  // ==================== v94: RELIGIOUS DAYS & HIJRI CALENDAR ====================
  const HIJRI_MONTHS_TR = [
    "Muharrem", "Safer", "Rebîülevvel", "Rebîülâhir",
    "Cemâziyelevvel", "Cemâziyelâhir", "Recep", "Şaban",
    "Ramazan", "Şevval", "Zilkâde", "Zilhicce"
  ];
  const TR_MONTHS_SHORT = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
  const TR_MONTHS_FULL = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  const TR_WEEKDAYS = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];

  // Official Diyanet İşleri Başkanlığı Dinî Günler Takvimi (2026–2027)
  const RELIGIOUS_DAYS_DATA = [
    // 2026
    { date: "2026-01-15", title: "Miraç Kandili", hijri: "26 Recep 1447", desc: "Peygamber Efendimizin (s.a.v.) İsrâ ve Miraç mucizesinin anıldığı mübarek gece." },
    { date: "2026-02-02", title: "Berat Kandili", hijri: "14 Şaban 1447", desc: "Ramazan'ın müjdecisi, af ve mağfiret niyazlarının yoğunlaştığı mübarek gece." },
    { date: "2026-02-19", title: "Ramazan Başlangıcı", hijri: "1 Ramazan 1447", desc: "On bir ayın sultanı, rahmet ve Kur'an ayı Ramazan-ı Şerif'in ilk günü." },
    { date: "2026-03-16", title: "Kadir Gecesi", hijri: "26 Ramazan 1447", desc: "Kur'an-ı Kerim'in indirilmeye başlandığı, bin aydan daha hayırlı gece." },
    { date: "2026-03-19", title: "Ramazan Bayramı Arefesi", hijri: "29 Ramazan 1447", desc: "Ramazan ayının son günü ve bayram hazırlık günü." },
    { date: "2026-03-20", title: "Ramazan Bayramı (1. Gün)", hijri: "1 Şevval 1447", desc: "Bir aylık oruç ve ibadetin ardından şükür ve kardeşlik bayramı." },
    { date: "2026-03-21", title: "Ramazan Bayramı (2. Gün)", hijri: "2 Şevval 1447", desc: "Ramazan Bayramı'nın ikinci günü." },
    { date: "2026-03-22", title: "Ramazan Bayramı (3. Gün)", hijri: "3 Şevval 1447", desc: "Ramazan Bayramı'nın üçüncü günü." },
    { date: "2026-05-26", title: "Kurban Bayramı Arefesi", hijri: "9 Zilhicce 1447", desc: "Hacda Arafat vakfesinin yapıldığı, dua ve tekbirlerle ihya edilen mübarek gün." },
    { date: "2026-05-27", title: "Kurban Bayramı (1. Gün)", hijri: "10 Zilhicce 1447", desc: "Teslimiyet, paylaşma ve yardımlaşma bilincinin yaşandığı Kurban Bayramı." },
    { date: "2026-05-28", title: "Kurban Bayramı (2. Gün)", hijri: "11 Zilhicce 1447", desc: "Kurban Bayramı'nın ikinci günü." },
    { date: "2026-05-29", title: "Kurban Bayramı (3. Gün)", hijri: "12 Zilhicce 1447", desc: "Kurban Bayramı'nın üçüncü günü." },
    { date: "2026-05-30", title: "Kurban Bayramı (4. Gün)", hijri: "13 Zilhicce 1447", desc: "Kurban Bayramı'nın dördüncü günü." },
    { date: "2026-06-16", title: "Hicrî Yılbaşı", hijri: "1 Muharrem 1448", desc: "Hicrî 1448 yılının ilk günü; hicretin ve yeni bir başlangıcın hatırlanması." },
    { date: "2026-06-25", title: "Aşûre Günü", hijri: "10 Muharrem 1448", desc: "Muharrem ayının onuncu günü; şükür, paylaşma ve tefekkür günü." },
    { date: "2026-08-24", title: "Mevlid Kandili", hijri: "11 Rebîülevvel 1448", desc: "Âlemlere rahmet olarak gönderilen Peygamber Efendimizin (s.a.v.) dünyayı teşrifinin yıldönümü." },
    { date: "2026-12-10", title: "Üç Aylar & Regâib Kandili", hijri: "1 Recep 1448", desc: "Recep, Şaban ve Ramazan aylarının başlangıcı ve Regâib gecesi." },
    // 2027
    { date: "2027-01-04", title: "Miraç Kandili", hijri: "26 Recep 1448", desc: "Peygamber Efendimizin (s.a.v.) İsrâ ve Miraç mucizesinin anıldığı mübarek gece." },
    { date: "2027-01-22", title: "Berat Kandili", hijri: "14 Şaban 1448", desc: "Ramazan'ın müjdecisi, af ve mağfiret niyazlarının yoğunlaştığı mübarek gece." },
    { date: "2027-02-08", title: "Ramazan Başlangıcı", hijri: "1 Ramazan 1448", desc: "On bir ayın sultanı, rahmet ve Kur'an ayı Ramazan-ı Şerif'in ilk günü." },
    { date: "2027-03-05", title: "Kadir Gecesi", hijri: "26 Ramazan 1448", desc: "Kur'an-ı Kerim'in indirilmeye başlandığı, bin aydan daha hayırlı gece." },
    { date: "2027-03-08", title: "Ramazan Bayramı Arefesi", hijri: "29 Ramazan 1448", desc: "Ramazan ayının son günü ve bayram hazırlık günü." },
    { date: "2027-03-09", title: "Ramazan Bayramı (1. Gün)", hijri: "1 Şevval 1448", desc: "Bir aylık oruç ve ibadetin ardından şükür ve kardeşlik bayramı." },
    { date: "2027-03-10", title: "Ramazan Bayramı (2. Gün)", hijri: "2 Şevval 1448", desc: "Ramazan Bayramı'nın ikinci günü." },
    { date: "2027-03-11", title: "Ramazan Bayramı (3. Gün)", hijri: "3 Şevval 1448", desc: "Ramazan Bayramı'nın üçüncü günü." },
    { date: "2027-05-15", title: "Kurban Bayramı Arefesi", hijri: "9 Zilhicce 1448", desc: "Hacda Arafat vakfesinin yapıldığı, dua ve tekbirlerle ihya edilen mübarek gün." },
    { date: "2027-05-16", title: "Kurban Bayramı (1. Gün)", hijri: "10 Zilhicce 1448", desc: "Teslimiyet, paylaşma ve yardımlaşma bilincinin yaşandığı Kurban Bayramı." },
    { date: "2027-05-17", title: "Kurban Bayramı (2. Gün)", hijri: "11 Zilhicce 1448", desc: "Kurban Bayramı'nın ikinci günü." },
    { date: "2027-05-18", title: "Kurban Bayramı (3. Gün)", hijri: "12 Zilhicce 1448", desc: "Kurban Bayramı'nın üçüncü günü." },
    { date: "2027-05-19", title: "Kurban Bayramı (4. Gün)", hijri: "13 Zilhicce 1448", desc: "Kurban Bayramı'nın dördüncü günü." },
    { date: "2027-06-06", title: "Hicrî Yılbaşı", hijri: "1 Muharrem 1449", desc: "Hicrî 1449 yılının ilk günü; hicretin ve yeni bir başlangıcın hatırlanması." },
    { date: "2027-06-15", title: "Aşûre Günü", hijri: "10 Muharrem 1449", desc: "Muharrem ayının onuncu günü; şükür, paylaşma ve tefekkür günü." },
    { date: "2027-08-13", title: "Mevlid Kandili", hijri: "11 Rebîülevvel 1449", desc: "Âlemlere rahmet olarak gönderilen Peygamber Efendimizin (s.a.v.) dünyayı teşrifinin yıldönümü." },
    { date: "2027-11-29", title: "Üç Ayların Başlangıcı", hijri: "1 Recep 1449", desc: "Recep, Şaban ve Ramazan aylarının başlangıcı." },
    { date: "2027-12-02", title: "Regâib Kandili", hijri: "4 Recep 1449", desc: "Recep ayının ilk cuma gecesi; dua, tevbe ve yenilenme gecesi." },
    { date: "2027-12-24", title: "Miraç Kandili", hijri: "26 Recep 1449", desc: "Peygamber Efendimizin (s.a.v.) İsrâ ve Miraç mucizesinin anıldığı mübarek gece." }
  ];

  let selectedCalendarYear = null;

  function parseLocalIsoDate(iso) {
    const [y, m, d] = String(iso).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }

  function getDayDiffFromToday(isoDate) {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const targetStart = parseLocalIsoDate(isoDate);
    return Math.round((targetStart.getTime() - todayStart.getTime()) / 86400000);
  }

  function getTodayHijriString(dateObj = new Date()) {
    try {
      const fmt = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
        day: "numeric",
        month: "numeric",
        year: "numeric"
      });
      const parts = fmt.formatToParts(dateObj);
      const day = Number(parts.find((p) => p.type === "day")?.value || 0);
      const month = Number(parts.find((p) => p.type === "month")?.value || 0);
      const year = Number(parts.find((p) => p.type === "year")?.value || 0);
      if (day >= 1 && month >= 1 && month <= 12 && year > 1400) {
        return `${day} ${HIJRI_MONTHS_TR[month - 1]} ${year}`;
      }
    } catch (e) {}
    return "Hicrî Takvim";
  }

  function getNextUpcomingReligiousDay() {
    for (let i = 0; i < RELIGIOUS_DAYS_DATA.length; i++) {
      const item = RELIGIOUS_DAYS_DATA[i];
      const diff = getDayDiffFromToday(item.date);
      if (diff >= 0) return { item, diff };
    }
    return null;
  }

  function updateHomeCalendarSubtitle() {
    const el = document.getElementById("menu-calendar-sub");
    if (!el) return;
    const hijri = getTodayHijriString();
    const next = getNextUpcomingReligiousDay();
    if (next) {
      const label = next.diff === 0 ? `Bugün: ${next.item.title}` : `${next.item.title}: ${next.diff} gün`;
      el.textContent = `${hijri} • ${label}`;
    } else {
      el.textContent = `${hijri} • Dinî günler takvimi`;
    }
  }

  function renderCalendarView() {
    const now = new Date();
    const hijriStr = getTodayHijriString(now);
    const gregStr = `${now.getDate()} ${TR_MONTHS_FULL[now.getMonth()]} ${now.getFullYear()}`;
    const weekdayStr = TR_WEEKDAYS[now.getDay()];

    const weekdayEl = document.getElementById("cal-today-weekday");
    const hijriEl = document.getElementById("cal-hijri-date");
    const gregEl = document.getElementById("cal-gregorian-date");
    if (weekdayEl) weekdayEl.textContent = weekdayStr;
    if (hijriEl) hijriEl.textContent = hijriStr;
    if (gregEl) gregEl.textContent = gregStr;

    const next = getNextUpcomingReligiousDay();
    if (!selectedCalendarYear) {
      selectedCalendarYear = next ? Number(next.item.date.slice(0, 4)) : (now.getFullYear() === 2026 ? 2026 : 2027);
    }

    const nextCard = document.getElementById("cal-next-card");
    if (nextCard) {
      if (next) {
        nextCard.classList.remove("hidden");
        const dt = parseLocalIsoDate(next.item.date);
        const cdEl = document.getElementById("cal-next-countdown");
        const titleEl = document.getElementById("cal-next-title");
        const metaEl = document.getElementById("cal-next-meta");
        const descEl = document.getElementById("cal-next-desc");
        if (cdEl) cdEl.textContent = next.diff === 0 ? "Bugün ★" : next.diff === 1 ? "Yarın" : `${next.diff} gün kaldı`;
        if (titleEl) titleEl.textContent = next.item.title;
        if (metaEl) {
          metaEl.textContent = `${dt.getDate()} ${TR_MONTHS_FULL[dt.getMonth()]} ${dt.getFullYear()} ${TR_WEEKDAYS[dt.getDay()]} • ${next.item.hijri}`;
        }
        if (descEl) descEl.textContent = next.item.desc;
      } else {
        nextCard.classList.add("hidden");
      }
    }

    const tab2026 = document.getElementById("tab-cal-2026");
    const tab2027 = document.getElementById("tab-cal-2027");
    if (tab2026) {
      const active26 = selectedCalendarYear === 2026;
      tab2026.classList.toggle("active", active26);
      tab2026.setAttribute("aria-selected", String(active26));
    }
    if (tab2027) {
      const active27 = selectedCalendarYear === 2027;
      tab2027.classList.toggle("active", active27);
      tab2027.setAttribute("aria-selected", String(active27));
    }

    const listEl = document.getElementById("cal-events-list");
    if (listEl) {
      listEl.innerHTML = "";
      const yearStr = String(selectedCalendarYear);
      const events = RELIGIOUS_DAYS_DATA.filter((ev) => ev.date.startsWith(yearStr));
      const frag = document.createDocumentFragment();
      events.forEach((ev) => {
        const dt = parseLocalIsoDate(ev.date);
        const diff = getDayDiffFromToday(ev.date);
        const isNext = next && next.item.date === ev.date;
        const isPast = diff < 0;

        const card = document.createElement("article");
        card.className = `cal-event-card${isNext ? " is-next" : ""}${isPast ? " is-past" : ""}`;
        const badgeText = diff === 0
          ? "Bugün ★"
          : diff === 1
            ? "Yarın"
            : diff > 1
              ? `${diff} gün`
              : "Geçti";

        card.innerHTML = `
          <div class="cal-date-box">
            <span class="cal-date-day">${String(dt.getDate()).padStart(2, "0")}</span>
            <span class="cal-date-month">${TR_MONTHS_SHORT[dt.getMonth()]}</span>
          </div>
          <div class="cal-event-body">
            <div class="cal-event-head">
              <span class="cal-event-title"></span>
              <span class="cal-event-badge">${badgeText}</span>
            </div>
            <div class="cal-event-meta">${TR_WEEKDAYS[dt.getDay()]} • ${ev.hijri}</div>
            <div class="cal-event-desc"></div>
          </div>
        `;
        card.querySelector(".cal-event-title").textContent = ev.title;
        card.querySelector(".cal-event-desc").textContent = ev.desc;
        frag.appendChild(card);
      });
      listEl.appendChild(frag);
    }
  }

  function bindCalendarEvents() {
    const menuCal = document.getElementById("menu-calendar");
    if (menuCal) {
      menuCal.addEventListener("click", () => navigateTo("calendar"));
    }
    const tab2026 = document.getElementById("tab-cal-2026");
    const tab2027 = document.getElementById("tab-cal-2027");
    if (tab2026) {
      tab2026.addEventListener("click", () => {
        selectedCalendarYear = 2026;
        renderCalendarView();
      });
    }
    if (tab2027) {
      tab2027.addEventListener("click", () => {
        selectedCalendarYear = 2027;
        renderCalendarView();
      });
    }
    const btnToggleCalPush = document.getElementById("btn-toggle-cal-push");
    if (btnToggleCalPush) {
      btnToggleCalPush.addEventListener("click", () => {
        if (isPushSubscribed) {
          disableDailyPushNotifications();
        } else {
          enableDailyPushNotifications();
        }
      });
    }
  }

  async function checkLocalReligiousDayNotification() {
    try {
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      const next = getNextUpcomingReligiousDay();
      if (!next || next.diff > 1) return;
      const key = `rk_rel_notif_${next.item.date}_${next.diff}`;
      if (localStorage.getItem(key) === "1") return;
      const title = next.diff === 0
        ? `${next.item.title} Mübarek Olsun`
        : `Yarın ${next.item.title}`;
      const body = next.diff === 0
        ? `${next.item.desc} (${next.item.hijri})`
        : `Yarın ${next.item.title} (${next.item.hijri}). ${next.item.desc}`;
      const reg = navigator.serviceWorker ? await navigator.serviceWorker.getRegistration() : null;
      if (reg && typeof reg.showNotification === "function") {
        await reg.showNotification(title, {
          body,
          icon: "./icon-192.png",
          badge: "./icon-192.png",
          tag: `rehberim-kuran-rel-${next.item.date}-${next.diff}`,
          data: { url: "/?view=calendar" }
        });
        localStorage.setItem(key, "1");
      }
    } catch (e) {}
  }

  // ==================== v87/v88: ACHIEVEMENTS (BAŞARILAR) VIEW ====================
  function updateSettingsAchievementsSummary() {
    const el = document.getElementById("settings-ach-summary");
    if (!el) return;
    ensureTodayDailyStats();
    const readSurahCount = Object.keys(state.readSurahs || {}).filter((k) => state.readSurahs[k]).length;
    const todayCount = state.dailyStats.readVerseKeys.length;
    const zs = ensureZikirState();
    el.textContent = `Bugün ${todayCount} âyet • ${readSurahCount}/114 Sûre • ${(zs.lifetimeTotal || 0).toLocaleString("tr-TR")} zikir`;
  }

  function renderAchievementsView() {
    ensureTodayDailyStats();
    const todayCount = state.dailyStats.readVerseKeys.length;
    const streak = getReadingStreak();
    const goal = [0, 5, 10, 20, 30].includes(state.dailyGoal) ? state.dailyGoal : 10;
    const goalReached = goal > 0 && todayCount >= goal;
    const dailyPct = goal > 0 ? Math.min(100, Math.round((todayCount / goal) * 100)) : (todayCount > 0 ? 100 : 0);

    const dailyStatusEl = document.getElementById("ach-daily-status-text");
    const streakEl = document.getElementById("ach-streak-badge");
    const dailyFillEl = document.getElementById("ach-daily-fill");
    const dailyPctEl = document.getElementById("ach-daily-pct");
    if (dailyStatusEl) {
      if (goal > 0) {
        dailyStatusEl.textContent = goalReached
          ? `Bugün ${todayCount} / ${goal} âyet • Bugünkü hedefine ulaştın ✓`
          : `Bugün ${todayCount} / ${goal} âyet okundu`;
      } else {
        dailyStatusEl.textContent = todayCount > 0
          ? `Bugün ${todayCount} âyet okudun (Günlük hedef gizli)`
          : "Bugün henüz âyet okunmadı";
      }
    }
    if (streakEl) {
      if (streak >= 2) streakEl.textContent = `✦ ${streak} gün üst üste`;
      else if (goalReached) streakEl.textContent = "Tebrikler ✦";
      else if (todayCount > 0) streakEl.textContent = "Devam et";
      else streakEl.textContent = "Huzurlu bir başlangıç";
    }
    if (dailyFillEl) dailyFillEl.style.width = `${dailyPct}%`;
    if (dailyPctEl) dailyPctEl.textContent = `%${dailyPct}`;

    // Overall Quran Progress
    const readSurahCount = Object.keys(state.readSurahs || {}).filter((k) => state.readSurahs[k]).length;
    const surahPct = Math.round((readSurahCount / 114) * 100);
    const readJuzCount = Object.keys(state.readJuzs || {}).filter((k) => state.readJuzs[k]).length;
    const juzPct = Math.round((readJuzCount / 30) * 100);

    const surahTextEl = document.getElementById("ach-surah-text");
    const surahPctEl = document.getElementById("ach-surah-pct");
    const surahFillEl = document.getElementById("ach-surah-fill");
    if (surahTextEl) surahTextEl.textContent = `Okunan Sûre: ${readSurahCount} / 114`;
    if (surahPctEl) surahPctEl.textContent = `%${surahPct}`;
    if (surahFillEl) surahFillEl.style.width = `${surahPct}%`;

    const juzTextEl = document.getElementById("ach-juz-text");
    const juzPctEl = document.getElementById("ach-juz-pct");
    const juzFillEl = document.getElementById("ach-juz-fill");
    if (juzTextEl) juzTextEl.textContent = `Okunan Cüz: ${readJuzCount} / 30`;
    if (juzPctEl) juzPctEl.textContent = `%${juzPct}`;
    if (juzFillEl) juzFillEl.style.width = `${juzPct}%`;

    const svEl = document.getElementById("ach-saved-verses-count");
    const shEl = document.getElementById("ach-saved-hadiths-count");
    const snEl = document.getElementById("ach-saved-notes-count");
    if (svEl) svEl.textContent = String(Object.keys(state.savedVerses || {}).length);
    if (shEl) shEl.textContent = String(Object.keys(state.savedHadiths || {}).length);
    if (snEl) snEl.textContent = String(Object.keys(state.savedNotes || {}).length);

    // Zikir Permanent Stats & Per-Dhikr List
    const zs = ensureZikirState();
    const todayZikirEl = document.getElementById("ach-zikir-today-count");
    const lifetimeZikirEl = document.getElementById("ach-zikir-lifetime-count");
    const roundsZikirEl = document.getElementById("ach-zikir-rounds-count");
    if (todayZikirEl) todayZikirEl.textContent = (zs.todayTotal || 0).toLocaleString("tr-TR");
    if (lifetimeZikirEl) lifetimeZikirEl.textContent = (zs.lifetimeTotal || 0).toLocaleString("tr-TR");
    if (roundsZikirEl) roundsZikirEl.textContent = (zs.completedRounds || 0).toLocaleString("tr-TR");

    const allDhikrs = getAllZikirItems();
    const activeEntries = [];
    allDhikrs.forEach((z) => {
      const entry = zs.items[z.id];
      if (!entry || (entry.count <= 0 && !(entry.rounds > 0))) return;
      const inProgress = entry.count > 0 && entry.target > 0;
      const done = !inProgress && entry.rounds > 0;
      const pct = inProgress ? Math.min(100, Math.round((entry.count / entry.target) * 100)) : 100;
      activeEntries.push({ z, entry, done, inProgress, pct });
    });

    const zikirListEl = document.getElementById("ach-zikir-list");
    if (zikirListEl) {
      zikirListEl.innerHTML = "";
      if (activeEntries.length === 0) {
        const empty = document.createElement("p");
        empty.className = "ach-empty-zikir";
        empty.textContent = "Henüz başlanmış bir zikir bulunmuyor. Zikirmatik'ten bir zikir seçerek başlayabilirsiniz.";
        zikirListEl.appendChild(empty);
      } else {
        const frag = document.createDocumentFragment();
        activeEntries.forEach(({ z, entry, done, inProgress, pct }) => {
          const row = document.createElement("div");
          row.className = `ach-zikir-row${done ? " completed" : ""}`;
          row.innerHTML = `
            <div class="ach-zikir-row-top">
              <span class="ach-zikir-row-title"></span>
              <span class="ach-zikir-row-count"></span>
            </div>
            <div class="ach-progress-track">
              <div class="ach-progress-fill" style="width: ${pct}%"></div>
            </div>
          `;
          row.querySelector(".ach-zikir-row-title").textContent = z.text;
          const roundSuffix = entry.rounds > 0 ? ` • ${entry.rounds} tur` : "";
          const totalLabel = entry.totalCount > 0 ? ` (${entry.totalCount.toLocaleString("tr-TR")} zikir)` : "";
          row.querySelector(".ach-zikir-row-count").textContent = inProgress
            ? `${entry.count.toLocaleString("tr-TR")} / ${entry.target.toLocaleString("tr-TR")} (%${pct})${roundSuffix}`
            : `Tamamlandı ✓ • ${entry.rounds} tur${totalLabel}`;
          frag.appendChild(row);
        });
        zikirListEl.appendChild(frag);
      }
    }
  }

  // ==================== FOCUS (DISTRACTION-FREE) READING MODE (v80) ====================
  let isFocusReadingMode = false;

  function enterFocusMode() {
    if (currentView !== "reader" || isFocusReadingMode) return;
    isFocusReadingMode = true;
    document.body.classList.add("focus-reading-mode");
    if (btnExitFocusMode) btnExitFocusMode.classList.remove("hidden");
    pushUiHistoryStep({ modal: "focus-mode" });
  }

  function exitFocusMode(options = {}) {
    if (!isFocusReadingMode) return;
    isFocusReadingMode = false;
    document.body.classList.remove("focus-reading-mode");
    if (btnExitFocusMode) btnExitFocusMode.classList.add("hidden");
    if (!options.fromPopState) {
      popUiHistoryStep();
    }
  }

  // ==================== JUZ (1–30) DATA & BROWSE VIEW (v80) ====================
  const JUZ_DATA = [
    { juz: 1, startSurahId: 1, startVerse: 1, endSurahId: 2, endVerse: 141 },
    { juz: 2, startSurahId: 2, startVerse: 142, endSurahId: 2, endVerse: 252 },
    { juz: 3, startSurahId: 2, startVerse: 253, endSurahId: 3, endVerse: 91 },
    { juz: 4, startSurahId: 3, startVerse: 92, endSurahId: 4, endVerse: 23 },
    { juz: 5, startSurahId: 4, startVerse: 24, endSurahId: 4, endVerse: 147 },
    { juz: 6, startSurahId: 4, startVerse: 148, endSurahId: 5, endVerse: 81 },
    { juz: 7, startSurahId: 5, startVerse: 82, endSurahId: 6, endVerse: 110 },
    { juz: 8, startSurahId: 6, startVerse: 111, endSurahId: 7, endVerse: 87 },
    { juz: 9, startSurahId: 7, startVerse: 88, endSurahId: 8, endVerse: 40 },
    { juz: 10, startSurahId: 8, startVerse: 41, endSurahId: 9, endVerse: 92 },
    { juz: 11, startSurahId: 9, startVerse: 93, endSurahId: 11, endVerse: 5 },
    { juz: 12, startSurahId: 11, startVerse: 6, endSurahId: 12, endVerse: 52 },
    { juz: 13, startSurahId: 12, startVerse: 53, endSurahId: 14, endVerse: 52 },
    { juz: 14, startSurahId: 15, startVerse: 1, endSurahId: 16, endVerse: 128 },
    { juz: 15, startSurahId: 17, startVerse: 1, endSurahId: 18, endVerse: 74 },
    { juz: 16, startSurahId: 18, startVerse: 75, endSurahId: 20, endVerse: 135 },
    { juz: 17, startSurahId: 21, startVerse: 1, endSurahId: 22, endVerse: 78 },
    { juz: 18, startSurahId: 23, startVerse: 1, endSurahId: 25, endVerse: 20 },
    { juz: 19, startSurahId: 25, startVerse: 21, endSurahId: 27, endVerse: 55 },
    { juz: 20, startSurahId: 27, startVerse: 56, endSurahId: 29, endVerse: 45 },
    { juz: 21, startSurahId: 29, startVerse: 46, endSurahId: 33, endVerse: 30 },
    { juz: 22, startSurahId: 33, startVerse: 31, endSurahId: 36, endVerse: 27 },
    { juz: 23, startSurahId: 36, startVerse: 28, endSurahId: 39, endVerse: 31 },
    { juz: 24, startSurahId: 39, startVerse: 32, endSurahId: 41, endVerse: 46 },
    { juz: 25, startSurahId: 41, startVerse: 47, endSurahId: 45, endVerse: 37 },
    { juz: 26, startSurahId: 46, startVerse: 1, endSurahId: 51, endVerse: 30 },
    { juz: 27, startSurahId: 51, startVerse: 31, endSurahId: 57, endVerse: 29 },
    { juz: 28, startSurahId: 58, startVerse: 1, endSurahId: 66, endVerse: 12 },
    { juz: 29, startSurahId: 67, startVerse: 1, endSurahId: 77, endVerse: 50 },
    { juz: 30, startSurahId: 78, startVerse: 1, endSurahId: 114, endVerse: 6 }
  ];

  let surahBrowseMode = "surahs"; // 'surahs' | 'juzs'

  function findVerseIndexInSurah(surah, targetVerseNum) {
    if (!surah || !Array.isArray(surah.verses)) return -1;
    const target = Number(targetVerseNum);
    return surah.verses.findIndex((v) => {
      const raw = String(v.verseNumber).trim();
      if (raw === String(target)) return true;
      const nums = raw
        .split(/[,\-–]+/)
        .map((x) => parseInt(x.trim(), 10))
        .filter((n) => !isNaN(n));
      if (nums.length === 1) return nums[0] === target;
      if (nums.length >= 2) {
        if (raw.includes("-") || raw.includes("–")) {
          return target >= nums[0] && target <= nums[nums.length - 1];
        }
        return nums.includes(target);
      }
      return false;
    });
  }

  function resolveJuzStart(juzObj) {
    if (!juzObj || !SURAHS.length) return null;
    const startSurah = SURAHS.find((s) => s.id === juzObj.startSurahId);
    const endSurah = SURAHS.find((s) => s.id === juzObj.endSurahId);
    if (!startSurah || !endSurah) return null;
    const startIdx = findVerseIndexInSurah(startSurah, juzObj.startVerse);
    if (startIdx < 0) return null;
    return {
      juz: juzObj.juz,
      startSurah,
      endSurah,
      startVerse: juzObj.startVerse,
      endVerse: juzObj.endVerse,
      startIdx,
      verse: startSurah.verses[startIdx]
    };
  }

  window.__JUZ_DATA = JUZ_DATA;
  window.__resolveJuzStart = resolveJuzStart;

  function setSurahBrowseMode(mode) {
    surahBrowseMode = mode === "juzs" ? "juzs" : "surahs";
    const isJuz = surahBrowseMode === "juzs";
    if (tabBrowseSurahs) {
      tabBrowseSurahs.classList.toggle("active", !isJuz);
      tabBrowseSurahs.setAttribute("aria-selected", !isJuz ? "true" : "false");
    }
    if (tabBrowseJuzs) {
      tabBrowseJuzs.classList.toggle("active", isJuz);
      tabBrowseJuzs.setAttribute("aria-selected", isJuz ? "true" : "false");
    }
    if (filterTabAll) {
      filterTabAll.textContent = isJuz ? "Tümü (30)" : "Tümü (114)";
    }
    if (surahSearchInput) {
      surahSearchInput.placeholder = isJuz
        ? "Cüz numarası veya sûre adı ara (1 - 30)..."
        : "Sûre adı veya numarası ara (1 - 114)...";
    }
    if (currentView === "surahs") {
      if (isJuz) {
        const readJuzCount = Object.keys(state.readJuzs || {}).filter((k) => state.readJuzs[k]).length;
        headerTitle.textContent = "Cüzler (1 - 30)";
        headerSubtitle.textContent = `${readJuzCount} / 30 Cüz Okundu`;
      } else {
        headerTitle.textContent = "Sûreler (1 - 114)";
        const nextS = getNextSurahToContinue();
        headerSubtitle.textContent = nextS ? `Sıradaki: ${nextS.id}. ${nextS.name} Sûresi` : "Tüm Sûreler";
      }
    }
    renderSurahList(false);
  }

  function renderJuzList() {
    if (!surahListContainer) return;
    if (!state.readJuzs || typeof state.readJuzs !== "object") state.readJuzs = {};

    const rawQ = surahSearchQuery.trim();
    const qStrict = normalizeSurahKey(rawQ);
    const qFold = normalizeTrFold(rawQ);

    const filtered = JUZ_DATA.filter((j) => {
      const isRead = !!state.readJuzs[j.juz];
      if (surahFilter === "read" && !isRead) return false;
      if (surahFilter === "unread" && isRead) return false;
      if (!rawQ) return true;
      if (String(j.juz).includes(rawQ) || `${j.juz}. cuz`.includes(qFold) || `${j.juz}. cüz`.includes(qStrict)) {
        return true;
      }
      const startS = SURAHS.find((s) => s.id === j.startSurahId);
      const endS = SURAHS.find((s) => s.id === j.endSurahId);
      const names = [startS ? startS.name : "", endS ? endS.name : ""].join(" ");
      return normalizeSurahKey(names).includes(qStrict) || normalizeTrFold(names).includes(qFold);
    });

    if (filtered.length === 0) {
      surahListContainer.innerHTML = "";
      const emptyWrap = document.createElement("div");
      emptyWrap.className = "empty-state-center";
      emptyWrap.style.padding = "44px 16px";
      const msg = document.createElement("p");
      msg.className = "empty-state-desc";
      msg.textContent = "Aramanızla eşleşen cüz bulunamadı.";
      emptyWrap.appendChild(msg);
      surahListContainer.appendChild(emptyWrap);
      return;
    }

    const fragment = document.createDocumentFragment();
    filtered.forEach((jObj) => {
      const resolved = resolveJuzStart(jObj);
      const isRead = !!state.readJuzs[jObj.juz];
      const startName = resolved ? resolved.startSurah.name : "";
      const endName = resolved ? resolved.endSurah.name : "";
      const rangeText = `${jObj.startSurahId}. ${startName} (${jObj.startVerse}) — ${jObj.endSurahId}. ${endName} (${jObj.endVerse})`;

      const row = document.createElement("div");
      row.className = `surah-row juz-row${isRead ? " is-read" : ""}`;
      row.dataset.juzNum = String(jObj.juz);

      row.innerHTML = `
        <div class="surah-row-top">
          <button class="surah-row-main" type="button" aria-label="${jObj.juz}. Cüzü Aç (${rangeText})">
            <div class="surah-num-star">${jObj.juz}</div>
            <div class="surah-info">
              <span class="surah-name">${jObj.juz}. Cüz</span>
              <div class="surah-meta-sub">${rangeText}</div>
            </div>
          </button>
          <button class="mark-read-btn ${isRead ? "checked" : ""}" type="button" title="${isRead ? "Okundu işaretini kaldır" : "Okundu olarak işaretle"}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span>${isRead ? "Okundu" : "Okundu İşaretle"}</span>
          </button>
        </div>
      `;

      row.querySelector(".surah-row-main").addEventListener("click", () => {
        if (resolved) {
          openSurahReader(resolved.startSurah.id, resolved.startIdx);
          showToast(`${jObj.juz}. Cüz — ${resolved.startSurah.name} Sûresi, ${jObj.startVerse}. Âyet`);
        }
      });

      row.querySelector(".mark-read-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        if (state.readJuzs[jObj.juz]) {
          delete state.readJuzs[jObj.juz];
          showToast(`${jObj.juz}. Cüz okundu işareti kaldırıldı`);
        } else {
          state.readJuzs[jObj.juz] = true;
          showToast(`${jObj.juz}. Cüz okundu işaretlendi`);
        }
        saveState();
        const cnt = Object.keys(state.readJuzs).filter((k) => state.readJuzs[k]).length;
        if (currentView === "surahs" && surahBrowseMode === "juzs") {
          headerSubtitle.textContent = `${cnt} / 30 Cüz Okundu`;
        }
        renderJuzList();
      });

      fragment.appendChild(row);
    });

    surahListContainer.innerHTML = "";
    surahListContainer.appendChild(fragment);
  }

  // ==================== SURAH LIST VIEW ====================
  function renderSurahList(scrollToNext = false) {
    if (surahBrowseMode === "juzs") {
      renderJuzList();
      return;
    }
    const nextSurah = getNextSurahToContinue();
    const nextSurahId = nextSurah ? nextSurah.id : null;

    const rawQ = surahSearchQuery.trim();
    const qStrict = normalizeSurahKey(rawQ);
    const qCompact = qStrict.replace(/\s+/g, "");
    const qFold = normalizeTrFold(rawQ);
    const qFoldCompact = qFold.replace(/\s+/g, "");

    const baseSurahs = SURAHS.filter((s) => {
      const isRead = !!state.readSurahs[s.id];
      if (surahFilter === "read" && !isRead) return false;
      if (surahFilter === "unread" && isRead) return false;
      return true;
    });

    let filtered = baseSurahs;
    if (qStrict) {
      const strictMatches = baseSurahs.filter((s) => {
        if (String(s.id).includes(rawQ)) return true;
        const nameKey = normalizeSurahKey(s.name);
        const nameCompact = nameKey.replace(/\s+/g, "");
        return (
          nameKey.includes(qStrict) ||
          nameCompact.includes(qCompact) ||
          `${nameKey} suresi`.includes(qStrict)
        );
      });
      if (strictMatches.length > 0) {
        filtered = strictMatches;
      } else if (qFold) {
        filtered = baseSurahs.filter((s) => {
          const nameFold = normalizeTrFold(s.name);
          const nameFoldCompact = nameFold.replace(/\s+/g, "");
          return (
            nameFold.includes(qFold) ||
            nameFoldCompact.includes(qFoldCompact) ||
            `${nameFold} suresi`.includes(qFold)
          );
        });
      } else {
        filtered = [];
      }
    }

    if (filtered.length === 0) {
      const trimmedQ = surahSearchQuery.trim();
      surahListContainer.innerHTML = "";
      const emptyWrap = document.createElement("div");
      emptyWrap.className = "empty-state-center";
      emptyWrap.style.padding = "44px 16px";
      const msg = document.createElement("p");
      msg.className = "empty-state-desc";
      msg.textContent = SURAHS.length === 0
        ? "Sûrelerin âyetleri şu anda doğrulama aşamasındadır. Doğrulanan âyetler burada görünecektir."
        : "Aramanızla eşleşen sûre bulunamadı.";
      emptyWrap.appendChild(msg);
      if (trimmedQ.length >= 2) {
        const searchBtn = document.createElement("button");
        searchBtn.type = "button";
        searchBtn.className = "secondary-pill-btn";
        searchBtn.textContent = `Tüm âyetlerde “${trimmedQ}” ara →`;
        searchBtn.addEventListener("click", () => openSearchView(trimmedQ));
        emptyWrap.appendChild(searchBtn);
      }
      surahListContainer.appendChild(emptyWrap);
      return;
    }

    const fragment = document.createDocumentFragment();
    let nextRowElement = null;

    filtered.forEach((surah) => {
      const isRead = !!state.readSurahs[surah.id];
      const isNextUp = surah.id === nextSurahId && !isRead;
      const savedIdx = state.surahProgress[surah.id] || 0;
      const hasPartial = !isRead && savedIdx > 0 && surah.verses[savedIdx];
      const partialVerseNum = hasPartial ? surah.verses[savedIdx].verseNumber : null;

      const row = document.createElement("div");
      row.className = `surah-row${isNextUp ? " is-next-up" : ""}${isRead ? " is-read" : ""}`;
      row.dataset.surahId = surah.id;

      let statusBarHTML = "";
      if (isNextUp) {
        statusBarHTML = `
          <button class="surah-row-status next-up" type="button">
            <span class="status-left-label">
              <span class="status-dot"></span>
              <span>Okumaya Devam Et</span>
            </span>
            <span class="status-verse-hint">${partialVerseNum ? `${partialVerseNum}. Âyet →` : "Başla →"}</span>
          </button>
        `;
      }

      const inlinePartialHTML = !isNextUp && hasPartial
        ? `<span class="surah-partial-inline"> • ${partialVerseNum}. Âyet'te</span>`
        : "";

      row.innerHTML = `
        <div class="surah-row-top">
          <button class="surah-row-main" type="button" aria-label="${surah.id}. ${surah.name} Sûresini Aç">
            <div class="surah-num-star">${surah.id}</div>
            <div class="surah-info">
              <span class="surah-name">${surah.name} Sûresi</span>
              <div class="surah-meta-sub">${surah.revelationType} • ${surah.totalVerses} Âyet${inlinePartialHTML}</div>
            </div>
          </button>
          <button class="mark-read-btn ${isRead ? "checked" : ""}" type="button" title="${isRead ? "Okundu işaretini kaldır" : "Okundu olarak işaretle"}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span>${isRead ? "Okundu" : "Okundu İşaretle"}</span>
          </button>
        </div>
        ${statusBarHTML}
      `;

      const mainBtn = row.querySelector(".surah-row-main");
      mainBtn.addEventListener("click", () => {
        openSurahReader(surah.id);
      });

      const statusBtn = row.querySelector(".surah-row-status");
      if (statusBtn) {
        statusBtn.addEventListener("click", () => {
          openSurahReader(surah.id);
        });
      }

      const markBtn = row.querySelector(".mark-read-btn");
      markBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleSurahRead(surah.id);
      });

      if (isNextUp) {
        nextRowElement = row;
      }
      fragment.appendChild(row);
    });

    surahListContainer.innerHTML = "";
    surahListContainer.appendChild(fragment);

    if (scrollToNext && nextRowElement && surahFilter === "all" && !rawQ) {
      setTimeout(() => {
        nextRowElement.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
    }
  }

  function toggleSurahRead(surahId) {
    const currentlyRead = !!state.readSurahs[surahId];
    if (currentlyRead) {
      delete state.readSurahs[surahId];
      showToast(`${surahId}. Sûre okunmadı olarak işaretlendi`);
    } else {
      state.readSurahs[surahId] = true;
      const nextS = getNextSurahToContinue();
      showToast(
        nextS
          ? `${surahId}. Sûre okundu! Sıradaki: ${nextS.id}. ${nextS.name} Sûresi`
          : `Tebrikler! Tüm sûreler okundu olarak işaretlendi.`
      );
    }
    saveState();
    renderSurahList(false);
  }

  // ==================== VERSE READER (VERTICAL SWIPE CARDS) ====================
  function openSurahReader(surahId, explicitVerseIdx = null) {
    const surah = SURAHS.find((s) => s.id === Number(surahId));
    if (!surah) return;

    activeSurah = surah;
    state.lastActiveSurah = surah.id;

    // Determine starting verse index: explicit or saved progress (if unfinished) or 0
    let startIdx = 0;
    if (typeof explicitVerseIdx === "number") {
      startIdx = explicitVerseIdx;
    } else if (typeof state.surahProgress[surah.id] === "number") {
      startIdx = state.surahProgress[surah.id];
    }
    startIdx = Math.max(0, Math.min(surah.verses.length - 1, startIdx));
    activeVerseIdx = startIdx;
    saveState();

    navigateTo("reader");
    listBuiltSurahId = null;
    buildVerseFeed(surah, startIdx);
    applyReadingMode(state.readingMode || "card", { scrollToCurrent: true, skipSave: true });
  }

  function updateReadingModeButtonsUI() {
    const mode = state.readingMode === "list" ? "list" : "card";
    if (btnModeCard) {
      btnModeCard.classList.toggle("active", mode === "card");
      btnModeCard.setAttribute("aria-pressed", mode === "card" ? "true" : "false");
    }
    if (btnModeList) {
      btnModeList.classList.toggle("active", mode === "list");
      btnModeList.setAttribute("aria-pressed", mode === "list" ? "true" : "false");
    }
  }

  function buildVerseListView(surah, startIdx) {
    if (!verseListView || !surah) return;
    if (listObserver) {
      listObserver.disconnect();
      listObserver = null;
    }

    const inner = document.createElement("div");
    inner.className = "list-reader-inner";

    const header = document.createElement("div");
    header.className = "list-surah-header";
    const showBesmele = surah.id !== 1 && surah.id !== 9;
    header.innerHTML = `
      <div class="list-surah-title-row">
        <h2 class="list-surah-title">${surah.id}. ${surah.name} Sûresi</h2>
      </div>
      <div class="list-surah-meta">${surah.revelationType} Dönemi • ${surah.totalVerses} Âyet</div>
      ${showBesmele ? '<p class="list-surah-besmele">Bismillâhirrahmânirrahîm</p>' : ""}
      <button type="button" class="list-jump-pill" id="btn-list-jump-verse">
        <span>Âyete Git (${surah.totalVerses} Âyet)</span>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"></polyline></svg>
      </button>
    `;
    const listJumpBtn = header.querySelector("#btn-list-jump-verse");
    if (listJumpBtn) {
      listJumpBtn.addEventListener("click", () => openJumpModal());
    }
    inner.appendChild(header);

    const surahHasAudio = hasSurahAudio(surah.id);
    const fragment = document.createDocumentFragment();

    surah.verses.forEach((verse, idx) => {
      const vKey = makeVerseKey(surah.id, verse.verseNumber);
      const isSaved = !!state.savedVerses[vKey];
      const existingNote = state.savedNotes[vKey];

      const item = document.createElement("article");
      item.className = "list-verse-item";
      item.dataset.idx = idx;
      item.dataset.verseKey = vKey;

      item.innerHTML = `
        <div class="list-verse-head">
          <button type="button" class="list-verse-badge" title="Âyete Git">${verse.verseNumber}. Âyet</button>
        </div>
        <p class="list-verse-text"></p>
        <div class="list-verse-note-preview ${existingNote ? "" : "hidden"}" data-note-preview="${vKey}"></div>
        <div class="list-verse-actions" role="group" aria-label="${verse.verseNumber}. Âyet İşlemleri">
          ${surahHasAudio ? `
          <button type="button" class="list-action-btn btn-list-listen" data-audio-key="${vKey}" title="Dinle">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
            </svg>
            <span class="list-action-label">Dinle</span>
          </button>` : ""}
          <button type="button" class="list-action-btn btn-list-save ${isSaved ? "active" : ""}" data-save-key="${vKey}" title="Kaydet">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
            </svg>
            <span class="list-action-label card-action-label">${isSaved ? "Kaydedildi" : "Kaydet"}</span>
          </button>
          <button type="button" class="list-action-btn btn-list-note ${existingNote ? "active" : ""}" data-note-key="${vKey}" title="Not Al">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20h9"></path>
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
            </svg>
            <span class="list-action-label card-action-label">${existingNote ? "Not Var" : "Not Al"}</span>
          </button>
          <button type="button" class="list-action-btn btn-list-share" title="Paylaş">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="18" cy="5" r="3"></circle>
              <circle cx="6" cy="12" r="3"></circle>
              <circle cx="18" cy="19" r="3"></circle>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
            </svg>
            <span class="list-action-label">Paylaş</span>
          </button>
        </div>
      `;

      item.querySelector(".list-verse-text").textContent = verse.text;
      const notePrev = item.querySelector(".list-verse-note-preview");
      if (notePrev) {
        if (existingNote) {
          notePrev.textContent = `📝 Notunuz: “${existingNote.note.slice(0, 80)}”`;
        }
        notePrev.addEventListener("click", () => openNoteModal(surah, verse, idx));
      }

      item.querySelector(".list-verse-badge").addEventListener("click", () => openJumpModal());
      const lBtn = item.querySelector(".btn-list-listen");
      if (lBtn) lBtn.addEventListener("click", () => togglePlayVerseAt(surah, idx));
      const sBtn = item.querySelector(".btn-list-save");
      if (sBtn) sBtn.addEventListener("click", () => toggleSaveVerse(surah, verse, sBtn));
      const nBtn = item.querySelector(".btn-list-note");
      if (nBtn) nBtn.addEventListener("click", () => openNoteModal(surah, verse, idx));
      const shBtn = item.querySelector(".btn-list-share");
      if (shBtn) shBtn.addEventListener("click", () => openShareModal(surah, verse));

      fragment.appendChild(item);
    });

    inner.appendChild(fragment);

    // Bottom Surah completion & next surah controls
    const isRead = !!state.readSurahs[surah.id];
    const nextSurah = SURAHS.find((s) => s.id === surah.id + 1) || null;
    const footer = document.createElement("div");
    footer.className = "list-surah-footer";

    const markReadBtn = document.createElement("button");
    markReadBtn.type = "button";
    markReadBtn.className = `list-footer-btn${isRead ? " checked" : ""}`;
    markReadBtn.id = "btn-list-mark-read";
    markReadBtn.textContent = isRead ? "Sûre Okundu ✓" : "Sûreyi Okundu İşaretle";
    markReadBtn.addEventListener("click", () => {
      toggleSurahRead(surah.id);
      const nowRead = !!state.readSurahs[surah.id];
      markReadBtn.classList.toggle("checked", nowRead);
      markReadBtn.textContent = nowRead ? "Sûre Okundu ✓" : "Sûreyi Okundu İşaretle";
    });
    footer.appendChild(markReadBtn);

    if (nextSurah) {
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "list-footer-btn primary";
      nextBtn.id = "btn-list-next-surah";
      nextBtn.textContent = `Sonraki Sûreye Geç: ${nextSurah.name} ›`;
      nextBtn.addEventListener("click", () => {
        state.readSurahs[surah.id] = true;
        state.surahProgress[surah.id] = 0;
        saveState();
        openSurahReader(nextSurah.id, 0);
      });
      footer.appendChild(nextBtn);
    }

    inner.appendChild(footer);
    verseListView.innerHTML = "";
    verseListView.appendChild(inner);
    listBuiltSurahId = surah.id;

    // Position at startIdx and attach scroll observer for automatic reading progress
    requestAnimationFrame(() => {
      const targetItem = verseListView.querySelector(`.list-verse-item[data-idx="${startIdx}"]`);
      if (targetItem && startIdx > 0) {
        targetItem.scrollIntoView({ behavior: "auto", block: "start" });
      } else {
        verseListView.scrollTop = 0;
      }

      listObserver = new IntersectionObserver(
        (entries) => {
          if (state.readingMode !== "list" || currentView !== "reader" || !activeSurah) return;
          let bestEntry = null;
          for (let i = 0; i < entries.length; i++) {
            const en = entries[i];
            if (en.isIntersecting && (!bestEntry || en.boundingClientRect.top < bestEntry.boundingClientRect.top)) {
              bestEntry = en;
            }
          }
          if (bestEntry) {
            const idx = Number(bestEntry.target.dataset.idx);
            if (!Number.isNaN(idx) && activeSurah.verses[idx]) {
              activeVerseIdx = idx;
              state.surahProgress[activeSurah.id] = idx;
              recordVerseReadToday(activeSurah, activeSurah.verses[idx]);
              recordOnboardingActivity("verse", `${activeSurah.id}:${idx}`);
              saveState();
              updateReaderCounter(activeSurah, idx);
            }
          }
        },
        {
          root: verseListView,
          rootMargin: "-12% 0px -60% 0px",
          threshold: 0.1
        }
      );

      verseListView.querySelectorAll(".list-verse-item").forEach((el) => listObserver.observe(el));
    });
  }

  function applyReadingMode(mode, options = {}) {
    const targetMode = mode === "list" ? "list" : "card";
    state.readingMode = targetMode;
    if (!options.skipSave) saveState();
    updateReadingModeButtonsUI();

    const isList = targetMode === "list";
    if (verseFeed) verseFeed.classList.toggle("hidden", isList);
    if (swipeHint) swipeHint.classList.toggle("hidden", isList);
    if (verseListView) verseListView.classList.toggle("hidden", !isList);

    if (!activeSurah || currentView !== "reader") return;

    if (isList) {
      if (listBuiltSurahId !== activeSurah.id) {
        buildVerseListView(activeSurah, activeVerseIdx);
      } else if (options.scrollToCurrent) {
        requestAnimationFrame(() => {
          const item = verseListView.querySelector(`.list-verse-item[data-idx="${activeVerseIdx}"]`);
          if (item) item.scrollIntoView({ behavior: "auto", block: "start" });
        });
      }
    } else {
      if (listObserver) {
        listObserver.disconnect();
        listObserver = null;
      }
      if (options.scrollToCurrent && verseFeed && verseFeed.children[activeVerseIdx]) {
        requestAnimationFrame(() => {
          verseFeed.style.scrollBehavior = "auto";
          verseFeed.scrollTop = activeVerseIdx * verseFeed.clientHeight;
          verseFeed.style.scrollBehavior = "";
        });
      }
    }
  }

  function jumpToVerseIndex(idx) {
    if (!activeSurah) return;
    const clamped = Math.max(0, Math.min(activeSurah.verses.length - 1, idx));
    activeVerseIdx = clamped;
    state.surahProgress[activeSurah.id] = clamped;
    saveState();
    updateReaderCounter(activeSurah, clamped);

    if (state.readingMode === "list" && verseListView) {
      const item = verseListView.querySelector(`.list-verse-item[data-idx="${clamped}"]`);
      if (item) {
        item.scrollIntoView({ behavior: "smooth", block: "center" });
        item.classList.add("list-verse-highlight");
        setTimeout(() => item.classList.remove("list-verse-highlight"), 1800);
      }
    } else if (verseFeed && verseFeed.children[clamped]) {
      verseFeed.children[clamped].scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function getCardDecorationSVG() {
    return `
      <svg class="card-corner-motif" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <path d="M4 4 L28 4 C16 16 16 28 4 28 Z" />
        <circle cx="18" cy="18" r="6" />
        <path d="M4 4 L4 44 M4 4 L44 4" />
      </svg>
      <svg class="card-mosque-silhouette" viewBox="0 0 800 160" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0,160 L0,135 L45,135 L45,118 C45,102 65,92 85,92 C105,92 125,102 125,118 L125,135 L165,135 L165,48 L172,18 L179,48 L179,135 L210,135 L210,110 C210,85 240,68 275,68 C310,68 340,85 340,110 L340,135 L355,135 L355,28 L363,2 L371,28 L371,135 L385,135 L385,98 C385,50 430,22 480,22 C530,22 575,50 575,98 L575,135 L589,135 L589,28 L597,2 L605,28 L605,135 L625,135 L625,112 C625,92 650,78 675,78 C700,78 725,92 725,112 L725,135 L760,135 L760,55 L766,28 L772,55 L772,135 L800,135 L800,160 Z" fill="currentColor"/>
      </svg>
    `;
  }

  function buildVerseFeed(surah, startIdx) {
    if (readerObserver) {
      readerObserver.disconnect();
    }

    const fragment = document.createDocumentFragment();
    const totalBlocks = surah.verses.length;

    surah.verses.forEach((verse, idx) => {
      const slide = document.createElement("div");
      slide.className = "verse-slide";
      slide.dataset.idx = idx;

      const vKey = makeVerseKey(surah.id, verse.verseNumber);
      const isSaved = !!state.savedVerses[vKey];
      const existingNote = state.savedNotes[vKey];
      const isLastVerse = idx === totalBlocks - 1;
      const lowerRef = formatLowerRef(surah.name, verse.verseNumber);

      slide.innerHTML = `
        <article class="verse-card">
          ${getCardDecorationSVG()}

          <!-- Top Verse Number Badge (Clickable to Jump to Any Verse) -->
          <button class="card-top-badge btn-card-jump" type="button" title="Âyete Git">
            <span class="badge-verse-num">${verse.verseNumber}. Âyet</span>
            <span class="badge-verse-total">/ ${surah.totalVerses}</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </button>

          <div class="verse-center-content">
            <div class="verse-center-inner">
              <p class="verse-turkish-text">${verse.text}</p>
              <span class="verse-ref-caption">${lowerRef}</span>
              <div class="verse-note-indicator ${existingNote ? "" : "hidden"}" data-note-preview="${vKey}"></div>
              ${isLastVerse
          ? `
                <div class="surah-complete-box">
                  <button class="btn-finish-surah" type="button">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                    <span>Sûreyi Bitir ve Sonraki Sûreye Geç</span>
                  </button>
                </div>
              `
          : ""
        }
            </div>
          </div>

          <!-- Sleek Bottom Action Dock: Dinle (if available) • Kaydet • Not Al • Paylaş -->
          <div class="verse-card-actions" role="group" aria-label="Âyet İşlemleri">
            ${hasVerseAudio(surah.id, verse.index)
              ? `<button class="verse-card-action-btn btn-card-listen" type="button" data-audio-key="${surah.id}:${idx}">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <polygon points="6 4 20 12 6 20 6 4"></polygon>
                  </svg>
                  <span class="card-action-label">Dinle</span>
                </button>
                <span class="verse-card-action-sep" aria-hidden="true"></span>`
              : ""
            }
            <button class="verse-card-action-btn btn-card-save ${isSaved ? "active" : ""}" type="button" data-save-key="${vKey}">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
              </svg>
              <span class="card-action-label">${isSaved ? "Kaydedildi" : "Kaydet"}</span>
            </button>
            <span class="verse-card-action-sep" aria-hidden="true"></span>
            <button class="verse-card-action-btn btn-card-note ${existingNote ? "active" : ""}" type="button" data-note-key="${vKey}">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
              </svg>
              <span class="card-action-label">${existingNote ? "Not Var" : "Not Al"}</span>
            </button>
            <span class="verse-card-action-sep" aria-hidden="true"></span>
            <button class="verse-card-action-btn btn-card-share" type="button">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="18" cy="5" r="3"></circle>
                <circle cx="6" cy="12" r="3"></circle>
                <circle cx="18" cy="19" r="3"></circle>
                <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
              </svg>
              <span class="card-action-label">Paylaş</span>
            </button>
          </div>
        </article>
      `;

      // Bind top verse badge (jump modal)
      slide.querySelector(".btn-card-jump").addEventListener("click", () => {
        openJumpModal();
      });

      // Bind bottom action dock buttons
      const listenBtn = slide.querySelector(".btn-card-listen");
      if (listenBtn) {
        listenBtn.addEventListener("click", () => {
          togglePlayVerseAt(surah, idx);
        });
      }
      const saveBtn = slide.querySelector(".btn-card-save");
      if (saveBtn) {
        saveBtn.addEventListener("click", () => {
          toggleSaveVerse(surah, verse, saveBtn);
        });
      }
      const noteBtn = slide.querySelector(".btn-card-note");
      if (noteBtn) {
        noteBtn.addEventListener("click", () => {
          openNoteModal(surah, verse, idx);
        });
      }
      const shareBtn = slide.querySelector(".btn-card-share");
      if (shareBtn) {
        shareBtn.addEventListener("click", () => {
          openShareModal(surah, verse);
        });
      }

      const noteIndicator = slide.querySelector(".verse-note-indicator");
      if (noteIndicator) {
        if (existingNote) {
          noteIndicator.textContent = `📝 Notunuz: “${existingNote.note.slice(0, 60)}”`;
        }
        noteIndicator.addEventListener("click", () => {
          openNoteModal(surah, verse, idx);
        });
      }

      const finishBtn = slide.querySelector(".btn-finish-surah");
      if (finishBtn) {
        finishBtn.addEventListener("click", () => {
          state.readSurahs[surah.id] = true;
          state.surahProgress[surah.id] = 0;
          saveState();
          const nextS = getNextSurahToContinue();
          if (nextS && nextS.id !== surah.id) {
            showToast(`${surah.name} Sûresi tamamlandı! ${nextS.name} Sûresine geçiliyor...`);
            openSurahReader(nextS.id, 0);
          } else {
            showToast(`${surah.name} Sûresi tamamlandı!`);
            if (viewHistory[viewHistory.length - 1] === "surahs") {
              goBack(false);
            } else {
              navigateTo("surahs", false);
            }
          }
        });
      }

      fragment.appendChild(slide);
    });

    // Reset scroll instantly (bypass smooth-scroll & snap) before populating slides
    verseFeed.style.scrollBehavior = "auto";
    verseFeed.style.scrollSnapType = "none";
    verseFeed.scrollTop = 0;

    verseFeed.innerHTML = "";
    verseFeed.appendChild(fragment);

    updateReaderCounter(surah, startIdx);
    if (surah.verses[startIdx]) {
      recordVerseReadToday(surah, surah.verses[startIdx]);
    }

    // Position synchronously to the starting slide before attaching IntersectionObserver
    if (startIdx > 0) {
      const targetSlide = verseFeed.children[startIdx];
      if (targetSlide) {
        verseFeed.scrollTop = targetSlide.offsetTop;
        showToast(`Kaldığınız ${surah.verses[startIdx].verseNumber}. âyetten devam ediliyor`);
      }
    } else {
      verseFeed.scrollTop = 0;
    }

    // Force layout, then restore snap/smooth-scroll and attach observer on next frame
    void verseFeed.offsetHeight;
    requestAnimationFrame(() => {
      if (activeSurah !== surah) return;
      if (startIdx > 0 && verseFeed.children[startIdx]) {
        verseFeed.scrollTop = verseFeed.children[startIdx].offsetTop;
      } else {
        verseFeed.scrollTop = 0;
      }
      verseFeed.style.scrollSnapType = "";
      verseFeed.style.scrollBehavior = "";

      readerObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
              const idx = Number(entry.target.dataset.idx);
              if (!Number.isNaN(idx) && activeSurah) {
                activeVerseIdx = idx;
                state.surahProgress[activeSurah.id] = idx;
                recordVerseReadToday(activeSurah, activeSurah.verses[idx]);
                recordOnboardingActivity("verse", `${activeSurah.id}:${idx}`);
                saveState();
                updateReaderCounter(activeSurah, idx);
                if (idx > 0) swipeHint.classList.add("fade-out");
              }
            }
          });
        },
        {
          root: verseFeed,
          threshold: 0.55
        }
      );

      Array.from(verseFeed.children).forEach((child) => readerObserver.observe(child));
    });

    // Show swipe hint briefly
    swipeHint.classList.remove("fade-out");
    setTimeout(() => {
      swipeHint.classList.add("fade-out");
    }, 3200);

    enforceVerseFontConsistency();
  }

  function applyKeepAwakeUI() {
    if (!btnToggleKeepAwake) return;
    btnToggleKeepAwake.classList.toggle("is-on", !!state.keepAwake);
    btnToggleKeepAwake.setAttribute("aria-checked", state.keepAwake ? "true" : "false");
    if (keepAwakeDesc) {
      keepAwakeDesc.textContent = state.keepAwake
        ? (currentView === "reader" ? "Şu an okuma ekranında aktif" : "Sûre okurken ekran açık tutulur")
        : "Okurken ekranın kararmasını önler";
    }
  }

  async function syncWakeLock() {
    applyKeepAwakeUI();
    const shouldStayAwake = !!(state.keepAwake && currentView === "reader" && document.visibilityState === "visible");

    if (window.AndroidNative && typeof window.AndroidNative.setKeepScreenOn === "function") {
      try {
        window.AndroidNative.setKeepScreenOn(shouldStayAwake);
      } catch (e) {}
    }

    if (!("wakeLock" in navigator) || !navigator.wakeLock) return;

    if (shouldStayAwake) {
      if (wakeLockSentinel && !wakeLockSentinel.released) return;
      try {
        wakeLockSentinel = await navigator.wakeLock.request("screen");
        wakeLockSentinel.addEventListener("release", () => {
          wakeLockSentinel = null;
        });
      } catch (e) {
        wakeLockSentinel = null;
      }
    } else if (wakeLockSentinel) {
      try {
        await wakeLockSentinel.release();
      } catch (e) {}
      wakeLockSentinel = null;
    }
  }

  function updateReaderCounter(surah, idx) {
    const v = surah.verses[idx];
    if (!v) return;
    readerCounterPill.textContent = `${v.verseNumber} / ${surah.totalVerses}. Âyet`;
    syncDrawerVerseState();
  }

  // ==================== SAVE VERSE ====================
  function toggleSaveVerse(surah, verse, btnEl) {
    const key = makeVerseKey(surah.id, verse.verseNumber);
    const exists = !!state.savedVerses[key];
    if (exists) {
      delete state.savedVerses[key];
      showToast("Âyet kaydedilenlerden çıkarıldı");
    } else {
      state.savedVerses[key] = {
        key,
        surahId: surah.id,
        surahName: surah.name,
        verseNumber: verse.verseNumber,
        text: verse.text,
        savedAt: Date.now()
      };
      showToast("Âyet kaydedilenlere eklendi");
      recordOnboardingActivity("save");
      setTimeout(() => evaluateOnboardingPrompt("save"), 650);
    }
    saveState();
    syncDrawerVerseState();

    if (btnEl) {
      const nowSaved = !exists;
      btnEl.classList.toggle("active", nowSaved);
      const svg = btnEl.querySelector("svg");
      if (svg) svg.setAttribute("fill", nowSaved ? "currentColor" : "none");
      const lbl = btnEl.querySelector(".card-action-label");
      if (lbl) lbl.textContent = nowSaved ? "Kaydedildi" : "Kaydet";
    }
    // Sync save button state across Card & List views
    const nowSavedSync = !exists;
    [verseFeed, verseListView].filter(Boolean).forEach((container) => {
      const syncBtn = container.querySelector(`[data-save-key="${key}"]`);
      if (syncBtn && syncBtn !== btnEl) {
        syncBtn.classList.toggle("active", nowSavedSync);
        const svg = syncBtn.querySelector("svg");
        if (svg) svg.setAttribute("fill", nowSavedSync ? "currentColor" : "none");
        const lbl = syncBtn.querySelector(".card-action-label");
        if (lbl) lbl.textContent = nowSavedSync ? "Kaydedildi" : "Kaydet";
      }
    });
  }

  function toggleSaveHadis(hadis, btnEl) {
    const key = String(hadis.id);
    const exists = !!state.savedHadiths[key];
    if (exists) {
      delete state.savedHadiths[key];
      showToast("Hadis kaydedilenlerden çıkarıldı");
    } else {
      state.savedHadiths[key] = {
        id: hadis.id,
        title: hadis.title,
        mainTopic: hadis.mainTopic,
        subTopic: hadis.subTopic,
        fullText: hadis.fullText,
        source: hadis.source,
        savedAt: Date.now()
      };
      showToast("Hadis kaydedilenlere eklendi");
      recordOnboardingActivity("save");
      setTimeout(() => evaluateOnboardingPrompt("save"), 650);
    }
    saveState();
    renderHomeStats();

    if (btnEl) {
      const nowSaved = !exists;
      btnEl.classList.toggle("active", nowSaved);
      const svg = btnEl.querySelector("svg");
      if (svg) svg.setAttribute("fill", nowSaved ? "currentColor" : "none");
      const lbl = btnEl.querySelector(".card-action-label");
      if (lbl) lbl.textContent = nowSaved ? "Kaydedildi" : "Kaydet";
    }
    // Sync save button state across Card & List views
    const nowSavedSync = !exists;
    [verseFeed, verseListView].filter(Boolean).forEach((container) => {
      const syncBtn = container.querySelector(`[data-save-key="${key}"]`);
      if (syncBtn && syncBtn !== btnEl) {
        syncBtn.classList.toggle("active", nowSavedSync);
        const svg = syncBtn.querySelector("svg");
        if (svg) svg.setAttribute("fill", nowSavedSync ? "currentColor" : "none");
        const lbl = syncBtn.querySelector(".card-action-label");
        if (lbl) lbl.textContent = nowSavedSync ? "Kaydedildi" : "Kaydet";
      }
    });
  }

  function openHadisAt(hadisId) {
    pendingHadisJumpId = hadisId;
    navigateTo("hadis");
  }

  function renderSavedVerses() {
    const verseItems = Object.values(state.savedVerses).sort((a, b) => b.savedAt - a.savedAt);
    const hadisItems = Object.values(state.savedHadiths).sort((a, b) => b.savedAt - a.savedAt);
    const noteItems = Object.values(state.savedNotes).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    if (tabSavedVerses) {
      tabSavedVerses.textContent = `Âyetler (${verseItems.length})`;
      tabSavedVerses.classList.toggle("active", activeSavedTab === "verses");
      tabSavedVerses.setAttribute("aria-selected", activeSavedTab === "verses" ? "true" : "false");
    }
    if (tabSavedHadiths) {
      tabSavedHadiths.textContent = `Hadisler (${hadisItems.length})`;
      tabSavedHadiths.classList.toggle("active", activeSavedTab === "hadiths");
      tabSavedHadiths.setAttribute("aria-selected", activeSavedTab === "hadiths" ? "true" : "false");
    }
    if (tabSavedNotes) {
      tabSavedNotes.textContent = `Notlar (${noteItems.length})`;
      tabSavedNotes.classList.toggle("active", activeSavedTab === "notes");
      tabSavedNotes.setAttribute("aria-selected", activeSavedTab === "notes" ? "true" : "false");
    }
    if (currentView === "saved-verses") {
      headerSubtitle.textContent = `${verseItems.length} Âyet • ${hadisItems.length} Hadis • ${noteItems.length} Not`;
    }

    if (activeSavedTab === "notes") {
      if (noteItems.length === 0) {
        savedVersesContainer.innerHTML = `
          <div class="empty-state-center">
            <div class="ornate-circle-icon">
              <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
              </svg>
            </div>
            <h2 class="empty-state-title">Henüz Kayıtlı Not Yok</h2>
            <p class="empty-state-desc">Âyet veya hadis okurken kartın altındaki “Not Al” butonuna dokunarak kendinize özel tefekkür notları oluşturabilirsiniz.</p>
          </div>
        `;
        return;
      }

      const fragment = document.createDocumentFragment();
      noteItems.forEach((item) => {
        const isHadisNote = item.type === "hadis" || String(item.key || "").startsWith("hadis:");
        const card = document.createElement("div");
        card.className = "saved-verse-card";
        card.innerHTML = `
          ${isHadisNote ? `
            <div class="saved-hadis-badge-row">
              <span class="saved-hadis-badge"></span>
              <span class="saved-hadis-badge topic"></span>
            </div>
          ` : ""}
          <div class="saved-note-box"></div>
          <p class="saved-verse-text" style="font-size:14.5px; opacity:0.88;"></p>
          <div class="saved-verse-ref"></div>
          <div class="saved-card-footer">
            <div style="display:flex; gap:8px;">
              <button class="card-mini-btn btn-note-open" type="button">${isHadisNote ? "Hadise Git" : "Âyete Git"}</button>
              <button class="card-mini-btn btn-note-edit" type="button">Düzenle</button>
            </div>
            <button class="card-mini-btn danger btn-note-remove" type="button">Sil</button>
          </div>
        `;

        card.querySelector(".saved-note-box").textContent = item.note;
        if (isHadisNote) {
          card.querySelector(".saved-hadis-badge:not(.topic)").textContent = item.title || "Hadis-i Şerif";
          card.querySelector(".saved-hadis-badge.topic").textContent = `${item.mainTopic || ""} • ${item.subTopic || ""}`.replace(/^ • | • $/g, "");
          card.querySelector(".saved-verse-text").textContent = item.text || "";
          card.querySelector(".saved-verse-ref").textContent = item.source || "";
        } else {
          card.querySelector(".saved-verse-text").textContent = `“${item.text}”`;
          card.querySelector(".saved-verse-ref").textContent = formatLowerRef(item.surahName, item.verseNumber);
        }

        card.querySelector(".btn-note-open").addEventListener("click", () => {
          if (isHadisNote) {
            openHadisAt(item.hadisId);
          } else {
            const s = SURAHS.find((x) => x.id === item.surahId);
            if (s) {
              const vIdx = s.verses.findIndex((v) => v.verseNumber === item.verseNumber);
              openSurahReader(s.id, vIdx >= 0 ? vIdx : 0);
            }
          }
        });

        card.querySelector(".btn-note-edit").addEventListener("click", () => {
          if (isHadisNote) {
            const fullHadis = HADISLER.find((x) => x.id === item.hadisId) || {
              id: item.hadisId,
              title: item.title,
              mainTopic: item.mainTopic,
              subTopic: item.subTopic,
              fullText: item.text,
              source: item.source
            };
            openHadisNoteModal(fullHadis);
          } else {
            openNoteModal(
              { id: item.surahId, name: item.surahName },
              { verseNumber: item.verseNumber, text: item.text },
              0
            );
          }
        });

        card.querySelector(".btn-note-remove").addEventListener("click", () => {
          delete state.savedNotes[item.key];
          saveState();
          refreshNoteUIOnCard(item.key);
          renderHomeStats();
          renderSavedVerses();
          showToast("Not silindi");
        });

        fragment.appendChild(card);
      });

      savedVersesContainer.innerHTML = "";
      savedVersesContainer.appendChild(fragment);
      return;
    }

    if (activeSavedTab === "hadiths") {
      if (hadisItems.length === 0) {
        savedVersesContainer.innerHTML = `
          <div class="empty-state-center">
            <div class="ornate-circle-icon">
              <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
              </svg>
            </div>
            <h2 class="empty-state-title">Henüz Kaydedilen Hadis Yok</h2>
            <p class="empty-state-desc">Türkçe Hadis ekranında beğendiğiniz hadisleri kartın altındaki “Kaydet” butonuna dokunarak buraya ekleyebilirsiniz.</p>
          </div>
        `;
        return;
      }

      const fragment = document.createDocumentFragment();
      hadisItems.forEach((item) => {
        const card = document.createElement("div");
        card.className = "saved-verse-card";
        card.innerHTML = `
          <div class="saved-hadis-badge-row">
            <span class="saved-hadis-badge"></span>
            <span class="saved-hadis-badge topic"></span>
          </div>
          <p class="saved-verse-text"></p>
          <div class="saved-verse-ref"></div>
          <div class="saved-card-footer">
            <div style="display:flex; gap:8px;">
              <button class="card-mini-btn btn-open-in-hadis" type="button">Hadiste Aç</button>
              <button class="card-mini-btn btn-share-saved-hadis" type="button">Paylaş</button>
            </div>
            <button class="card-mini-btn danger btn-remove-saved-hadis" type="button">Kaldır</button>
          </div>
        `;

        card.querySelector(".saved-hadis-badge:not(.topic)").textContent = item.title;
        card.querySelector(".saved-hadis-badge.topic").textContent = `${item.mainTopic} • ${item.subTopic}`;
        card.querySelector(".saved-verse-text").textContent = item.fullText;
        card.querySelector(".saved-verse-ref").textContent = item.source;

        card.querySelector(".btn-open-in-hadis").addEventListener("click", () => {
          openHadisAt(item.id);
        });

        card.querySelector(".btn-share-saved-hadis").addEventListener("click", () => {
          const fullHadis = HADISLER.find((x) => x.id === item.id) || item;
          openHadisShareModal(fullHadis);
        });

        card.querySelector(".btn-remove-saved-hadis").addEventListener("click", () => {
          delete state.savedHadiths[String(item.id)];
          saveState();
          renderHomeStats();
          renderSavedVerses();
          showToast("Hadis kayıtlardan kaldırıldı");
        });

        fragment.appendChild(card);
      });

      savedVersesContainer.innerHTML = "";
      savedVersesContainer.appendChild(fragment);
      return;
    }

    const items = verseItems;
    if (items.length === 0) {
      savedVersesContainer.innerHTML = `
        <div class="empty-state-center">
          <div class="ornate-circle-icon">
            <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
            </svg>
          </div>
          <h2 class="empty-state-title">Henüz Kaydedilen Âyet Yok</h2>
          <p class="empty-state-desc">Okuma ekranında beğendiğiniz âyetleri âyet kartının altındaki “Kaydet” butonuna dokunarak buraya ekleyebilirsiniz.</p>
        </div>
      `;
      return;
    }

    const fragment = document.createDocumentFragment();
    items.forEach((item) => {
      const card = document.createElement("div");
      card.className = "saved-verse-card";
      card.innerHTML = `
        <p class="saved-verse-text">“${item.text}”</p>
        <div class="saved-verse-ref">${formatLowerRef(item.surahName, item.verseNumber)}</div>
        <div class="saved-card-footer">
          <div style="display:flex; gap:8px;">
            <button class="card-mini-btn btn-open-in-surah" type="button">Sûrede Aç</button>
            <button class="card-mini-btn btn-share-saved" type="button">Paylaş</button>
          </div>
          <button class="card-mini-btn danger btn-remove-saved" type="button">Kaldır</button>
        </div>
      `;

      card.querySelector(".btn-open-in-surah").addEventListener("click", () => {
        const s = SURAHS.find((x) => x.id === item.surahId);
        if (s) {
          const vIdx = s.verses.findIndex((v) => v.verseNumber === item.verseNumber);
          openSurahReader(s.id, vIdx >= 0 ? vIdx : 0);
        }
      });

      card.querySelector(".btn-share-saved").addEventListener("click", () => {
        openShareModal({ id: item.surahId, name: item.surahName }, { verseNumber: item.verseNumber, text: item.text });
      });

      card.querySelector(".btn-remove-saved").addEventListener("click", () => {
        delete state.savedVerses[item.key];
        saveState();
        renderHomeStats();
        renderSavedVerses();
        showToast("Âyet kayıtlardan kaldırıldı");
      });

      fragment.appendChild(card);
    });

    savedVersesContainer.innerHTML = "";
    savedVersesContainer.appendChild(fragment);
  }

  // ==================== NOTES MODAL ====================
  function makeHadisNoteKey(hadisId) {
    return `hadis:${hadisId}`;
  }

  function openNoteModal(surah, verse, idx, options = {}) {
    const wasHidden = noteModal.classList.contains("hidden");
    modalTargetVerse = { type: "verse", surah, verse, idx };
    const key = makeVerseKey(surah.id, verse.verseNumber);
    const existing = state.savedNotes[key];

    noteModalRef.textContent = formatLowerRef(surah.name, verse.verseNumber);
    noteModalVersePreview.textContent = `“${verse.text}”`;
    noteTextarea.value = existing ? existing.note : "";
    btnDeleteNote.classList.toggle("hidden", !existing);

    noteModal.classList.remove("hidden");
    if (wasHidden && !options.reuseHistorySlot) pushUiHistoryStep();
    activateModalFocus(noteModal, noteTextarea);
  }

  function openHadisNoteModal(hadis, options = {}) {
    const wasHidden = noteModal.classList.contains("hidden");
    modalTargetVerse = { type: "hadis", hadis };
    const key = makeHadisNoteKey(hadis.id);
    const existing = state.savedNotes[key];

    noteModalRef.textContent = `${hadis.title} • ${hadis.mainTopic}`;
    noteModalVersePreview.textContent = hadis.fullText;
    noteTextarea.value = existing ? existing.note : "";
    btnDeleteNote.classList.toggle("hidden", !existing);

    noteModal.classList.remove("hidden");
    if (wasHidden && !options.reuseHistorySlot) pushUiHistoryStep();
    activateModalFocus(noteModal, noteTextarea);
  }

  function closeNoteModal(options = {}) {
    const wasOpen = !noteModal.classList.contains("hidden");
    noteModal.classList.add("hidden");
    modalTargetVerse = null;
    if (wasOpen) releaseModalFocus(noteModal);
    if (wasOpen && !options.fromPopState) popUiHistoryStep();
  }

  function saveCurrentNote() {
    if (!modalTargetVerse) return;
    const isHadis = modalTargetVerse.type === "hadis";
    const key = isHadis
      ? makeHadisNoteKey(modalTargetVerse.hadis.id)
      : makeVerseKey(modalTargetVerse.surah.id, modalTargetVerse.verse.verseNumber);
    const val = noteTextarea.value.trim();

    if (!val) {
      delete state.savedNotes[key];
      showToast("Boş not kaldırıldı");
    } else if (isHadis) {
      const h = modalTargetVerse.hadis;
      state.savedNotes[key] = {
        key,
        type: "hadis",
        hadisId: h.id,
        title: h.title,
        mainTopic: h.mainTopic,
        subTopic: h.subTopic,
        text: h.fullText,
        source: h.source,
        note: val,
        updatedAt: Date.now()
      };
      showToast("Hadis notunuz kaydedildi");
      recordOnboardingActivity("note");
    } else {
      const { surah, verse } = modalTargetVerse;
      state.savedNotes[key] = {
        key,
        type: "verse",
        surahId: surah.id,
        surahName: surah.name,
        verseNumber: verse.verseNumber,
        text: verse.text,
        note: val,
        updatedAt: Date.now()
      };
      showToast("Notunuz kaydedildi");
      recordOnboardingActivity("note");
    }
    saveState();
    refreshNoteUIOnCard(key);
    renderHomeStats();
    if (currentView === "saved-verses") renderSavedVerses();
    closeNoteModal();
  }

  function deleteCurrentNote() {
    if (!modalTargetVerse) return;
    const isHadis = modalTargetVerse.type === "hadis";
    const key = isHadis
      ? makeHadisNoteKey(modalTargetVerse.hadis.id)
      : makeVerseKey(modalTargetVerse.surah.id, modalTargetVerse.verse.verseNumber);
    delete state.savedNotes[key];
    saveState();
    refreshNoteUIOnCard(key);
    renderHomeStats();
    if (currentView === "saved-verses") renderSavedVerses();
    showToast("Not silindi");
    closeNoteModal();
  }

  function refreshNoteUIOnCard(key) {
    const noteObj = state.savedNotes[key];
    const containers = [verseFeed, verseListView, hadisFeed, topicDetailList].filter(Boolean);
    containers.forEach((container) => {
      const btn = container.querySelector(`[data-note-key="${key}"]`);
      if (btn) {
        btn.classList.toggle("active", !!noteObj);
        const lbl = btn.querySelector(".card-action-label");
        if (lbl) lbl.textContent = noteObj ? "Not Var" : "Not Al";
      }
      const preview = container.querySelector(`[data-note-preview="${key}"]`);
      if (preview) {
        if (noteObj) {
          preview.textContent = `📝 Notunuz: “${noteObj.note.slice(0, 60)}”`;
          preview.classList.remove("hidden");
        } else {
          preview.classList.add("hidden");
        }
      }
    });
    syncDrawerVerseState();
  }

  // ==================== JUMP TO VERSE MODAL ====================
  function closeJumpModal(options = {}) {
    const wasOpen = !jumpModal.classList.contains("hidden");
    jumpModal.classList.add("hidden");
    if (wasOpen) releaseModalFocus(jumpModal);
    if (wasOpen && !options.fromPopState) popUiHistoryStep();
  }

  function openJumpModal() {
    if (!activeSurah) return;
    const wasHidden = jumpModal.classList.contains("hidden");
    jumpModalSub.textContent = `${activeSurah.name} Sûresi (${activeSurah.totalVerses} Âyet)`;
    const fragment = document.createDocumentFragment();
    activeSurah.verses.forEach((v, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `jump-num-btn${idx === activeVerseIdx ? " active" : ""}`;
      btn.textContent = v.verseNumber;
      btn.addEventListener("click", () => {
        closeJumpModal();
        jumpToVerseIndex(idx);
      });
      fragment.appendChild(btn);
    });
    jumpGrid.innerHTML = "";
    jumpGrid.appendChild(fragment);
    jumpModal.classList.remove("hidden");
    if (wasHidden) pushUiHistoryStep();
    activateModalFocus(jumpModal, jumpGrid.querySelector(".jump-num-btn.active") || btnCloseJumpModal);
  }

  // ==================== SOCIAL MEDIA CARD GENERATOR & SHARE ====================
  let currentShareData = null;

  const SHARE_THEMES = {
    emerald: {
      bg0: "#14533E",
      bg1: "#09261C",
      outerFrame: "rgba(232, 199, 130, 0.48)",
      innerFrame: "rgba(232, 199, 130, 0.2)",
      cornerStroke: "rgba(232, 199, 130, 0.28)",
      accent: "#E8C782",
      text: "#FFFDF8",
      ref: "#E8C782",
      mosque: "rgba(216, 174, 100, 0.11)",
      watermark: "rgba(255, 253, 248, 0.46)"
    },
    parchment: {
      bg0: "#FFFDF9",
      bg1: "#F1E8DA",
      outerFrame: "rgba(184, 137, 61, 0.48)",
      innerFrame: "rgba(20, 83, 62, 0.15)",
      cornerStroke: "rgba(184, 137, 61, 0.26)",
      accent: "#B8893D",
      text: "#1A211D",
      ref: "#14533E",
      mosque: "rgba(20, 83, 62, 0.08)",
      watermark: "rgba(20, 83, 62, 0.45)"
    },
    night: {
      bg0: "#121720",
      bg1: "#06080C",
      outerFrame: "rgba(216, 174, 100, 0.38)",
      innerFrame: "rgba(255, 255, 255, 0.09)",
      cornerStroke: "rgba(216, 174, 100, 0.24)",
      accent: "#D8AE64",
      text: "#F4EFE6",
      ref: "#D8AE64",
      mosque: "rgba(216, 174, 100, 0.09)",
      watermark: "rgba(244, 239, 230, 0.42)"
    }
  };

  const SHARE_FORMATS = {
    square: { w: 1080, h: 1080 },
    portrait: { w: 1080, h: 1440 },
    story: { w: 1080, h: 1920 }
  };

  function syncShareOptionButtons() {
    shareThemeBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.shareTheme === state.shareTheme);
    });
    shareFormatBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.shareFormat === state.shareFormat);
    });
  }

  function openShareModal(surah, verse, options = {}) {
    const wasHidden = shareModal.classList.contains("hidden");
    currentShareData = { type: "verse", surah, verse };
    if (shareModalTitle) shareModalTitle.textContent = "Âyet Kartını Paylaş";
    if (shareModalSub) shareModalSub.textContent = "Sosyal medya için özel tasarlanmış âyet kartı";
    syncShareOptionButtons();
    drawShareCardOnCanvas(currentShareData);
    shareModal.classList.remove("hidden");
    if (wasHidden && !options.reuseHistorySlot) pushUiHistoryStep();
    activateModalFocus(shareModal, btnCloseShareModal);
  }

  function openHadisShareModal(hadis, options = {}) {
    const wasHidden = shareModal.classList.contains("hidden");
    currentShareData = { type: "hadis", hadis };
    if (shareModalTitle) shareModalTitle.textContent = "Hadis Kartını Paylaş";
    if (shareModalSub) shareModalSub.textContent = "Sosyal medya için özel tasarlanmış hadis kartı";
    syncShareOptionButtons();
    drawShareCardOnCanvas(currentShareData);
    shareModal.classList.remove("hidden");
    if (wasHidden && !options.reuseHistorySlot) pushUiHistoryStep();
    activateModalFocus(shareModal, btnCloseShareModal);
  }

  function redrawCurrentShareCard() {
    if (currentShareData) {
      drawShareCardOnCanvas(currentShareData);
    }
  }

  function closeShareModal(options = {}) {
    const wasOpen = !shareModal.classList.contains("hidden");
    shareModal.classList.add("hidden");
    if (wasOpen) releaseModalFocus(shareModal);
    if (wasOpen && !options.fromPopState) popUiHistoryStep();
  }

  function wrapCanvasLines(ctx, text, maxWidth) {
    const words = text.split(" ");
    const lines = [];
    let currentLine = "";
    words.forEach((word) => {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(testLine).width > maxWidth && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    });
    if (currentLine) lines.push(currentLine);
    return lines;
  }

  function drawShareCardOnCanvas(shareData) {
    const isHadis = shareData && shareData.type === "hadis";
    const palette = SHARE_THEMES[state.shareTheme] || SHARE_THEMES.emerald;
    const fmt = SHARE_FORMATS[state.shareFormat] || SHARE_FORMATS.portrait;
    if (shareCanvas.width !== fmt.w) shareCanvas.width = fmt.w;
    if (shareCanvas.height !== fmt.h) shareCanvas.height = fmt.h;

    const ctx = shareCanvas.getContext("2d");
    const W = shareCanvas.width;
    const H = shareCanvas.height;

    // 1. Background Gradient
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, palette.bg0);
    grad.addColorStop(1, palette.bg1);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 2. Outer & Inner Golden Frames
    ctx.strokeStyle = palette.outerFrame;
    ctx.lineWidth = 4;
    ctx.strokeRect(48, 48, W - 96, H - 96);

    ctx.strokeStyle = palette.innerFrame;
    ctx.lineWidth = 2;
    ctx.strokeRect(68, 68, W - 136, H - 136);

    // 3. Subtle Geometric Star Ornaments in Corners
    ctx.save();
    ctx.strokeStyle = palette.cornerStroke;
    ctx.lineWidth = 2.5;
    const corners = [
      [110, 110],
      [W - 110, 110],
      [110, H - 110],
      [W - 110, H - 110]
    ];
    corners.forEach(([cx, cy]) => {
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();

    // 4. Top Header (Bismillah for Verse / Hadis-i Şerif + Topic for Hadith)
    const headerY = state.shareFormat === "story" ? 210 : state.shareFormat === "square" ? 138 : 155;
    ctx.fillStyle = palette.accent;
    ctx.font = "600 30px 'Nunito', sans-serif";
    ctx.textAlign = "center";
    if (isHadis) {
      ctx.fillText("Hadis-i Şerif", W / 2, headerY);
      const topicLine = `${shareData.hadis.mainTopic}  •  ${shareData.hadis.subTopic}`;
      ctx.fillStyle = palette.ref;
      ctx.font = "500 22px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(topicLine, W / 2, headerY + 40);
    } else {
      ctx.fillText("Bismillâhirrahmânirrahîm", W / 2, headerY);
    }

    // 5. Mosque Silhouette at Bottom
    ctx.save();
    ctx.fillStyle = palette.mosque;
    const baseY = H - 68;
    const silScale = state.shareFormat === "square" ? 0.78 : 1;
    ctx.fillRect(68, baseY - 25, W - 136, 25);
    ctx.beginPath();
    ctx.arc(W / 2, baseY - 25, 130 * silScale, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(W / 2 - 210, baseY - 25, 70 * silScale, Math.PI, 0);
    ctx.arc(W / 2 + 210, baseY - 25, 70 * silScale, Math.PI, 0);
    ctx.fill();
    const minH = Math.round(215 * silScale);
    const minPeak = Math.round(50 * silScale);
    ctx.fillRect(W / 2 - 330, baseY - 25 - minH, 22, minH);
    ctx.beginPath();
    ctx.moveTo(W / 2 - 330, baseY - 25 - minH);
    ctx.lineTo(W / 2 - 319, baseY - 25 - minH - minPeak);
    ctx.lineTo(W / 2 - 308, baseY - 25 - minH);
    ctx.fill();

    ctx.fillRect(W / 2 + 308, baseY - 25 - minH, 22, minH);
    ctx.beginPath();
    ctx.moveTo(W / 2 + 308, baseY - 25 - minH);
    ctx.lineTo(W / 2 + 319, baseY - 25 - minH - minPeak);
    ctx.lineTo(W / 2 + 330, baseY - 25 - minH);
    ctx.fill();
    ctx.restore();

    // 6. Centered Text Fitted Inside Safe Vertical Zone (Dynamic Bottom Clearance)
    const text = isHadis ? shareData.hadis.fullText : `“${shareData.verse.text}”`;
    const activeFontCss = FONT_MAP[state.fontFamily] || FONT_MAP.nunito;
    const maxWidth = W - 210;
    const footerCenterY = H - (state.shareFormat === "square" ? 104 : 118);
    const footerTopEdge = footerCenterY - 40;
    const refClearance = 64;
    const safeTop = headerY + (isHadis ? 96 : 78);
    const safeBottom = footerTopEdge - refClearance;
    const maxSafeHeight = Math.max(260, safeBottom - safeTop);

    let fontSize = state.shareFormat === "story" ? 50 : state.shareFormat === "square" ? 42 : 46;
    if (text.length > 550) fontSize -= 18;
    else if (text.length > 420) fontSize -= 14;
    else if (text.length > 280) fontSize -= 9;
    else if (text.length > 160) fontSize -= 4;

    let lines = [];
    let lineHeight = fontSize * 1.5;
    let totalTextHeight = 0;

    while (fontSize >= 16) {
      ctx.font = `500 ${fontSize}px ${activeFontCss}`;
      lines = wrapCanvasLines(ctx, text, maxWidth);
      lineHeight = fontSize * 1.46;
      totalTextHeight = lines.length * lineHeight;
      if (totalTextHeight <= maxSafeHeight) break;
      fontSize -= 2;
    }

    ctx.font = `500 ${fontSize}px ${activeFontCss}`;
    ctx.fillStyle = palette.text;
    ctx.textAlign = "center";

    const availableVertical = Math.max(0, maxSafeHeight - totalTextHeight);
    const startY = safeTop + availableVertical / 2 + fontSize * 0.85;

    lines.forEach((line, i) => {
      ctx.fillText(line, W / 2, startY + i * lineHeight);
    });

    // 7. Reference Below Text (Strictly Above Footer Signature)
    const refText = isHadis
      ? shareData.hadis.source
      : formatLowerRef(shareData.surah.name, shareData.verse.verseNumber);
    const rawRefY = startY + totalTextHeight + 34;
    const refY = Math.min(rawRefY, footerTopEdge - 20);
    ctx.font = "600 25px 'Plus Jakarta Sans', sans-serif";
    ctx.fillStyle = palette.ref;
    ctx.fillText(refText, W / 2, refY);

    // 8. Refined Low-Opacity Brand Signature Lockup at Bottom
    drawShareLogoLockup(ctx, W, H, palette, state.shareFormat, footerCenterY);

    window.__lastShareCardMeta = {
      type: isHadis ? "hadis" : "verse",
      theme: state.shareTheme,
      format: state.shareFormat,
      width: W,
      height: H,
      signature: "Rehber Kur'an • Türkçe Meal & Hadis",
      refY: Math.round(refY),
      footerTopEdge: Math.round(footerTopEdge),
      overlap: refY >= footerTopEdge
    };
  }

  const shareBrandLogoImg = new Image();
  shareBrandLogoImg.src = "icon-192.png?v=39";
  shareBrandLogoImg.onload = () => {
    if (currentShareData && shareModal && !shareModal.classList.contains("hidden")) {
      redrawCurrentShareCard();
    }
  };

  function traceRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawShareLogoLockup(ctx, W, H, palette, format, customCenterY) {
    const centerY = typeof customCenterY === "number" ? customCenterY : H - (format === "square" ? 104 : 118);
    const dividerY = centerY - 30;
    const badgeSize = 32;
    const badgeRadius = 8;
    const gap = 12;
    const brandText = "Rehber Kur'an • Türkçe Meal & Hadis";

    ctx.save();
    ctx.globalAlpha = 0.78;

    // Subtle horizontal hairline above signature
    const ruleHalfW = Math.min(260, (W - 220) / 2);
    const ruleGrad = ctx.createLinearGradient(W / 2 - ruleHalfW, dividerY, W / 2 + ruleHalfW, dividerY);
    ruleGrad.addColorStop(0, "rgba(216, 174, 100, 0)");
    ruleGrad.addColorStop(0.5, palette.outerFrame);
    ruleGrad.addColorStop(1, "rgba(216, 174, 100, 0)");
    ctx.strokeStyle = ruleGrad;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(W / 2 - ruleHalfW, dividerY);
    ctx.lineTo(W / 2 + ruleHalfW, dividerY);
    ctx.stroke();

    ctx.font = "500 20px 'Plus Jakarta Sans', sans-serif";
    const textWidth = ctx.measureText(brandText).width;
    const totalW = badgeSize + gap + textWidth;
    const startX = (W - totalW) / 2;
    const badgeX = startX;
    const badgeY = centerY - badgeSize / 2;

    // Small Rounded App Logo Badge
    ctx.save();
    traceRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, badgeRadius);
    ctx.fillStyle = "#0E3B2B";
    ctx.fill();
    ctx.restore();

    if (shareBrandLogoImg.complete && shareBrandLogoImg.naturalWidth > 0) {
      ctx.save();
      traceRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, badgeRadius);
      ctx.clip();
      ctx.drawImage(shareBrandLogoImg, badgeX, badgeY, badgeSize, badgeSize);
      ctx.restore();
    }

    traceRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, badgeRadius);
    ctx.strokeStyle = palette.outerFrame;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Subtle Signature Typography
    ctx.fillStyle = palette.ref;
    ctx.font = "500 20px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(brandText, badgeX + badgeSize + gap, centerY + 1);
    ctx.restore();
  }

  function getShareFormattedText() {
    if (!currentShareData) return "";
    if (currentShareData.type === "hadis") {
      return formatHadisShareText(currentShareData.hadis);
    }
    const { surah, verse } = currentShareData;
    return `“${verse.text}”\n${formatLowerRef(surah.name, verse.verseNumber)}`;
  }

  // ==================== EVENT LISTENERS ====================
  function bindEvents() {
    btnBack.addEventListener("click", () => goBack(false));
    if (btnBrandHome) btnBrandHome.addEventListener("click", () => navigateHomeFromLogo());
    if (btnArapcaBackHome) btnArapcaBackHome.addEventListener("click", () => goBack(false));

    window.addEventListener("popstate", (e) => {
      const incomingSeq = e && e.state && typeof e.state.rkSeq === "number" ? e.state.rkSeq : 0;
      if (incomingSeq >= uiHistorySeq) return;
      uiHistorySeq = incomingSeq;
      handleHardwareOrBrowserBack(true);
    });

    // Accessible Keyboard Handling: Escape exits Focus Mode or closes open modal, Tab traps focus
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isFocusReadingMode && (!activeFocusModal || activeFocusModal.classList.contains("hidden"))) {
        e.preventDefault();
        exitFocusMode();
        return;
      }
      if (!activeFocusModal || activeFocusModal.classList.contains("hidden")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        handleHardwareOrBrowserBack(false);
        return;
      }
      if (e.key === "Tab") {
        const focusables = getModalFocusables(activeFocusModal);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !activeFocusModal.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !activeFocusModal.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    });

    // Audio Mini Bar Controls
    if (btnAudioPlayPause) {
      btnAudioPlayPause.addEventListener("click", () => {
        if (!quranAudio.src) return;
        if (quranAudio.paused) {
          quranAudio.play().catch(() => showToast("Ses oynatılamadı"));
        } else {
          quranAudio.pause();
        }
      });
    }
    if (btnAudioSpeed) {
      btnAudioSpeed.addEventListener("click", () => {
        const speeds = [1, 1.25, 0.85];
        const nextIdx = (speeds.indexOf(state.audioSpeed) + 1) % speeds.length;
        state.audioSpeed = speeds[nextIdx];
        quranAudio.playbackRate = state.audioSpeed;
        saveState();
        syncAudioMiniBarUI();
        updateMediaSessionPositionState();
        showToast(`Okuma hızı: ${state.audioSpeed}x`);
      });
    }
    if (btnAudioAuto) {
      btnAudioAuto.addEventListener("click", () => {
        state.audioAutoAdvance = !state.audioAutoAdvance;
        saveState();
        syncAudioMiniBarUI();
        showToast(state.audioAutoAdvance ? "Sonraki âyete otomatik geçiş açık" : "Otomatik geçiş kapatıldı");
      });
    }
    if (btnAudioClose) {
      btnAudioClose.addEventListener("click", () => stopVerseAudio(true));
    }

    quranAudio.addEventListener("play", () => {
      syncAudioMiniBarUI();
      updateMediaSessionPlaybackState("playing");
      updateMediaSessionPositionState();
    });
    quranAudio.addEventListener("pause", () => {
      syncAudioMiniBarUI();
      updateMediaSessionPlaybackState(quranAudio.getAttribute("src") ? "paused" : "none");
      updateMediaSessionPositionState();
    });
    quranAudio.addEventListener("loadedmetadata", () => {
      updateMediaSessionPositionState();
    });
    quranAudio.addEventListener("ratechange", () => {
      updateMediaSessionPositionState();
    });
    quranAudio.addEventListener("timeupdate", () => {
      if (!quranAudio.duration || !Number.isFinite(quranAudio.duration)) return;
      const pct = Math.min(100, Math.max(0, (quranAudio.currentTime / quranAudio.duration) * 100));
      if (audioProgressFill) audioProgressFill.style.width = `${pct}%`;
      if (audioTimeLabel) audioTimeLabel.textContent = formatAudioTime(quranAudio.currentTime);
    });
    quranAudio.addEventListener("ended", () => {
      if (
        state.audioAutoAdvance &&
        activeSurah &&
        activeSurah.id === audioCurrentSurahId &&
        audioCurrentSlideIdx + 1 < activeSurah.verses.length
      ) {
        const nextIdx = audioCurrentSlideIdx + 1;
        const nextVerse = activeSurah.verses[nextIdx];
        if (nextVerse && hasVerseAudio(activeSurah.id, nextVerse.index)) {
          scrollReaderToVerseIndex(activeSurah, nextIdx);
          playVerseAudioAt(activeSurah, nextIdx);
          return;
        }
      }
      updateMediaSessionPlaybackState("paused");
      syncAudioMiniBarUI();
    });
    quranAudio.addEventListener("error", () => {
      if (!quranAudio.getAttribute("src")) return;
      stopVerseAudio(false);
      showToast("Ses yüklenemedi, internet bağlantınızı kontrol edin");
    });

    // Settings Page
    btnSettings.addEventListener("click", () => openSettingsPage());

    if (drawerBtnShare) {
      drawerBtnShare.addEventListener("click", () => {
        if (activeSurah && activeSurah.verses[activeVerseIdx]) {
          openShareModal(activeSurah, activeSurah.verses[activeVerseIdx]);
        }
      });
    }

    if (drawerBtnSave) {
      drawerBtnSave.addEventListener("click", () => {
        if (activeSurah && activeSurah.verses[activeVerseIdx]) {
          toggleSaveVerse(activeSurah, activeSurah.verses[activeVerseIdx], null);
        }
      });
    }

    if (drawerBtnNote) {
      drawerBtnNote.addEventListener("click", () => {
        if (activeSurah && activeSurah.verses[activeVerseIdx]) {
          openNoteModal(activeSurah, activeSurah.verses[activeVerseIdx], activeVerseIdx);
        }
      });
    }

    btnThemeLight.addEventListener("click", () => applyTheme("light"));
    btnThemeDark.addEventListener("click", () => applyTheme("dark"));
    if (btnThemeSepia) btnThemeSepia.addEventListener("click", () => applyTheme("sepia"));
    if (btnFocusMode) btnFocusMode.addEventListener("click", () => enterFocusMode());
    if (btnExitFocusMode) btnExitFocusMode.addEventListener("click", () => exitFocusMode());
    if (tabBrowseSurahs) tabBrowseSurahs.addEventListener("click", () => setSurahBrowseMode("surahs"));
    if (tabBrowseJuzs) tabBrowseJuzs.addEventListener("click", () => setSurahBrowseMode("juzs"));

    if (btnDailyVerseOpen) {
      btnDailyVerseOpen.addEventListener("click", () => {
        if (!activeDailyVerse) renderDailyVerseHero();
        if (activeDailyVerse) {
          openSurahReader(activeDailyVerse.surah.id, activeDailyVerse.verseIdx);
        }
      });
    }
    if (btnDailyVerseShare) {
      btnDailyVerseShare.addEventListener("click", () => {
        if (!activeDailyVerse) renderDailyVerseHero();
        if (activeDailyVerse) {
          openShareModal(activeDailyVerse.surah, activeDailyVerse.verse);
        }
      });
    }

    if (hadisTopicSelect) {
      hadisTopicSelect.addEventListener("change", () => {
        activeHadisTopic = hadisTopicSelect.value || "all";
        renderHadisView();
      });
    }
    if (btnHadisJump) {
      btnHadisJump.addEventListener("click", () => openHadisJumpModal());
    }
    if (btnCloseHadisJumpModal) {
      btnCloseHadisJumpModal.addEventListener("click", () => closeHadisJumpModal());
    }
    if (hadisJumpModal) {
      hadisJumpModal.addEventListener("click", (e) => {
        if (e.target === hadisJumpModal) closeHadisJumpModal();
      });
    }
    if (hadisJumpForm) {
      hadisJumpForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const val = parseInt(hadisJumpInput ? hadisJumpInput.value : "", 10);
        if (!isNaN(val) && val >= 1 && val <= HADISLER.length) {
          closeHadisJumpModal();
          jumpToHadisNumber(val);
        } else {
          showToast(`Lütfen 1 ile ${HADISLER.length} arasında bir sayı girin`);
        }
      });
    }
    hadisJumpChips.forEach((chip) => {
      chip.addEventListener("click", () => {
        const n = parseInt(chip.dataset.hadisNum, 10);
        if (!isNaN(n)) {
          closeHadisJumpModal();
          jumpToHadisNumber(n);
        }
      });
    });

    fontFamilyBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        applyFontFamily(btn.dataset.font);
      });
    });

    btnFontDecrease.addEventListener("click", () => applyFontSize(state.fontSize - 2));
    btnFontIncrease.addEventListener("click", () => applyFontSize(state.fontSize + 2));

    if (appVersionLabel && window.APP_BUILD_VERSION) {
      appVersionLabel.textContent = "v" + window.APP_BUILD_VERSION;
    }

    if (btnModeCard) {
      btnModeCard.addEventListener("click", () => applyReadingMode("card", { scrollToCurrent: true }));
    }
    if (btnModeList) {
      btnModeList.addEventListener("click", () => applyReadingMode("list", { scrollToCurrent: true }));
    }
    updateReadingModeButtonsUI();

    if (btnExportBackup) {
      btnExportBackup.addEventListener("click", () => {
        exportUserBackupJson();
      });
    }

    if (btnImportBackup && inputImportBackup) {
      btnImportBackup.addEventListener("click", () => {
        inputImportBackup.value = "";
        inputImportBackup.click();
      });
      inputImportBackup.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) importUserBackupFile(file);
        inputImportBackup.value = "";
      });
    }

    if (btnForceRefresh) {
      btnForceRefresh.addEventListener("click", () => {
        if (!window.location.protocol.startsWith("http")) {
          showToast("Yerel sürüm v" + (window.APP_BUILD_VERSION || "25") + " kullanılıyor");
          return;
        }
        showToast("Güncelleme kontrol ediliyor...");
        fetch("version.json?cb=" + Date.now(), { cache: "no-store" })
          .then((res) => (res.ok ? res.json() : null))
          .then((info) => {
            if (!info || !info.version) {
              showToast("Bağlantı kontrol edilemedi");
              return;
            }
            const latest = String(info.version);
            try {
              sessionStorage.setItem("rk_reloaded_v_" + latest, "1");
            } catch (e) {}
            const u = new URL(window.location.href);
            u.searchParams.set("v", latest);
            u.searchParams.set("cb", Date.now().toString(36));
            const finishReload = () => window.location.replace(u.toString());
            if ("caches" in window) {
              caches
                .keys()
                .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
                .then(finishReload)
                .catch(finishReload);
            } else {
              finishReload();
            }
          })
          .catch(() => {
            showToast("İnternet bağlantısı olmadan yenilenemedi");
          });
      });
    }
    fontSizeSlider.addEventListener("input", (e) => applyFontSize(Number(e.target.value)));

    // Global Verse Search triggers
    if (btnOpenSearch) {
      btnOpenSearch.addEventListener("click", () => openSearchView());
    }
    if (drawerBtnSearch) {
      drawerBtnSearch.addEventListener("click", () => {
        if (currentView === "search") return;
        openSearchView();
      });
    }
    if (globalSearchInput) {
      globalSearchInput.addEventListener("input", (e) => {
        globalSearchQuery = e.target.value;
        if (btnClearGlobalSearch) {
          btnClearGlobalSearch.classList.toggle("hidden", globalSearchQuery.trim().length === 0);
        }
        clearTimeout(globalSearchTimer);
        globalSearchTimer = setTimeout(() => {
          globalSearchLimit = 40;
          executeGlobalSearch();
        }, 200);
      });
    }
    if (btnClearGlobalSearch) {
      btnClearGlobalSearch.addEventListener("click", () => {
        globalSearchQuery = "";
        if (globalSearchInput) {
          globalSearchInput.value = "";
          globalSearchInput.focus();
        }
        btnClearGlobalSearch.classList.add("hidden");
        globalSearchLimit = 40;
        globalSearchTab = "verses";
        executeGlobalSearch();
      });
    }
    if (tabSearchVerses) {
      tabSearchVerses.addEventListener("click", () => {
        globalSearchTab = "verses";
        globalSearchLimit = 40;
        executeGlobalSearch();
      });
    }
    if (tabSearchHadiths) {
      tabSearchHadiths.addEventListener("click", () => {
        globalSearchTab = "hadiths";
        globalSearchLimit = 40;
        executeGlobalSearch();
      });
    }

    dailyGoalBtns.forEach((btn) => {
      btn.addEventListener("click", () => setDailyGoal(btn.dataset.goal));
    });

    if (btnHeroEditGoal) {
      const handleEditGoalTrigger = (e) => {
        e.preventDefault();
        e.stopPropagation();
        openDailyGoalSettings();
      };
      btnHeroEditGoal.addEventListener("click", handleEditGoalTrigger);
      btnHeroEditGoal.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          handleEditGoalTrigger(e);
        }
      });
    }

    if (btnToggleKeepAwake) {
      btnToggleKeepAwake.addEventListener("click", () => {
        state.keepAwake = !state.keepAwake;
        saveState();
        if (viewName !== "reader") {
      stopVerseAudio(true);
    }

    syncWakeLock();
        showToast(state.keepAwake ? "Okuma sırasında ekran açık kalacak" : "Ekran kilidi normale döndü");
      });
    }

    document.addEventListener("visibilitychange", () => {
      if (state.keepAwake && currentView === "reader") {
        if (viewName !== "reader") {
      stopVerseAudio(true);
    }

    syncWakeLock();
      }
    });

    shareThemeBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.shareTheme = btn.dataset.shareTheme;
        saveState();
        syncShareOptionButtons();
        redrawCurrentShareCard();
      });
    });

    shareFormatBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.shareFormat = btn.dataset.shareFormat;
        saveState();
        syncShareOptionButtons();
        redrawCurrentShareCard();
      });
    });

    if (tabSavedVerses) {
      tabSavedVerses.addEventListener("click", () => {
        activeSavedTab = "verses";
        renderSavedVerses();
      });
    }
    if (tabSavedHadiths) {
      tabSavedHadiths.addEventListener("click", () => {
        activeSavedTab = "hadiths";
        renderSavedVerses();
      });
    }
    if (tabSavedNotes) {
      tabSavedNotes.addEventListener("click", () => {
        activeSavedTab = "notes";
        renderSavedVerses();
      });
    }

    // Home Menu Buttons
    menuTurkceKuran.addEventListener("click", () => navigateTo("surahs"));
    menuHadis.addEventListener("click", () => navigateTo("hadis"));
    if (menuTopics) {
      menuTopics.addEventListener("click", () => navigateTo("topics"));
    }
    if (tabTopicVerses) {
      tabTopicVerses.addEventListener("click", () => {
        activeTopicTab = "verses";
        renderTopicDetailView();
      });
    }
    if (tabTopicHadiths) {
      tabTopicHadiths.addEventListener("click", () => {
        activeTopicTab = "hadiths";
        renderTopicDetailView();
      });
    }
    menuSavedVerses.addEventListener("click", () => navigateTo("saved-verses"));
    bindZikirmatikEvents();

    // Surah List Search & Filter
    surahSearchInput.addEventListener("input", (e) => {
      surahSearchQuery = e.target.value;
      renderSurahList(false);
    });

    filterTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        filterTabs.forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        surahFilter = tab.dataset.filter;
        renderSurahList(false);
      });
    });

    // Reader Jump Modal
    btnJumpVerse.addEventListener("click", openJumpModal);
    btnCloseJumpModal.addEventListener("click", () => closeJumpModal());
    jumpModal.addEventListener("click", (e) => {
      if (e.target === jumpModal) closeJumpModal();
    });

    // Note Modal
    btnCloseNoteModal.addEventListener("click", () => closeNoteModal());
    btnSaveNote.addEventListener("click", saveCurrentNote);
    btnDeleteNote.addEventListener("click", deleteCurrentNote);
    noteModal.addEventListener("click", (e) => {
      if (e.target === noteModal) closeNoteModal();
    });

    // Share Modal
    btnCloseShareModal.addEventListener("click", () => closeShareModal());
    shareModal.addEventListener("click", (e) => {
      if (e.target === shareModal) closeShareModal();
    });

    // PWA Install Card & Guide Modal (Always open branded install guide sheet first)
    // Single platform-aware home install row is bound inside initPwaSupport()
    if (btnCloseInstallModal) {
      btnCloseInstallModal.addEventListener("click", () => closeInstallModal());
    }
    if (installGuideModal) {
      installGuideModal.addEventListener("click", (e) => {
        if (e.target === installGuideModal) closeInstallModal();
      });
    }
    if (tabInstallAndroid) {
      tabInstallAndroid.addEventListener("click", () => switchInstallTab("android"));
    }
    if (tabInstallIos) {
      tabInstallIos.addEventListener("click", () => switchInstallTab("ios"));
    }
    if (btnNativeInstallTrigger) {
      btnNativeInstallTrigger.addEventListener("click", () => triggerNativeInstall());
    }
    if (btnNativeInstallDesktop) {
      btnNativeInstallDesktop.addEventListener("click", () => triggerNativeInstall());
    }

    // Daily Web Push Notifications
    if (btnToggleDailyPush) {
      btnToggleDailyPush.addEventListener("click", () => {
        if (isPushSubscribed) {
          disableDailyPushNotifications();
        } else {
          enableDailyPushNotifications();
        }
      });
    }
    if (btnEnablePushBanner) {
      btnEnablePushBanner.addEventListener("click", () => enableDailyPushNotifications());
    }
    if (btnDismissPushBanner) {
      btnDismissPushBanner.addEventListener("click", () => {
        try {
          localStorage.setItem(PUSH_BANNER_DISMISSED_KEY, "1");
        } catch (e) {}
        if (pushInviteBanner) pushInviteBanner.classList.add("hidden");
      });
    }
    if (btnPushPromptAccept) {
      btnPushPromptAccept.addEventListener("click", async () => {
        if (isPushBusy) return;
        const origText = btnPushPromptAccept.textContent;
        btnPushPromptAccept.disabled = true;
        btnPushPromptAccept.textContent = "İzin isteniyor...";
        try {
          // Call Notification.requestPermission() BEFORE closing modal / calling history.back()
          // so Chrome never cancels the permission bubble on history navigation.
          const ok = await enableDailyPushNotifications();
          const ob = loadOnboardingState();
          if (ok) {
            ob.pushGranted = true;
            saveOnboardingState(ob);
          } else {
            ob.pushDismissCount = (ob.pushDismissCount || 0) + 1;
            ob.pushLastDismissedAt = Date.now();
            saveOnboardingState(ob);
          }
          closePushPromptModal();
        } finally {
          btnPushPromptAccept.disabled = false;
          btnPushPromptAccept.textContent = origText;
        }
      });
    }
    if (btnPushPromptLater) {
      btnPushPromptLater.addEventListener("click", () => dismissPushPromptForToday());
    }
    if (pushPromptModal) {
      pushPromptModal.addEventListener("click", (e) => {
        if (e.target === pushPromptModal) dismissPushPromptForToday();
      });
    }

    btnDownloadCard.addEventListener("click", () => {
      if (!currentShareData) return;
      const dataUrl = shareCanvas.toDataURL("image/png");
      if (window.AndroidNative && typeof window.AndroidNative.shareCardImage === "function") {
        try {
          window.AndroidNative.shareCardImage(dataUrl, getShareFormattedText());
          return;
        } catch (e) {}
      }
      const link = document.createElement("a");
      const isHadis = currentShareData.type === "hadis";
      link.download = isHadis
        ? `hadis-karti-${currentShareData.hadis.id}-${state.shareFormat}.png`
        : `ayet-karti-${currentShareData.surah.id}-${currentShareData.verse.verseNumber}-${state.shareFormat}.png`;
      link.href = dataUrl;
      link.click();
      recordOnboardingActivity("share");
      showToast(isHadis ? "Hadis kartı görseli indirildi" : "Âyet kartı görseli indirildi");
    });

    btnNativeShare.addEventListener("click", async () => {
      if (!currentShareData) return;
      const isHadis = currentShareData.type === "hadis";
      const shareTitle = isHadis ? "Rehber Kur'an — Hadis Kartı" : "Rehber Kur'an — Âyet Kartı";
      const fileName = isHadis ? "hadis-karti.png" : "ayet-karti.png";
      const text = getShareFormattedText();
      if (window.AndroidNative && typeof window.AndroidNative.shareCardImage === "function") {
        try {
          window.AndroidNative.shareCardImage(shareCanvas.toDataURL("image/png"), text);
          return;
        } catch (e) {}
      }
      try {
        const blob = await new Promise((res) => shareCanvas.toBlob(res, "image/png"));
        const file = new File([blob], fileName, { type: "image/png" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: shareTitle,
            text,
            files: [file]
          });
          recordOnboardingActivity("share");
          return;
        }
        if (navigator.share) {
          await navigator.share({
            title: shareTitle,
            text
          });
          recordOnboardingActivity("share");
          return;
        }
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
      // Fallback: download image + copy text
      btnDownloadCard.click();
    });

    btnShareWhatsapp.addEventListener("click", () => {
      const text = encodeURIComponent(getShareFormattedText());
      window.open(`https://wa.me/?text=${text}`, "_blank", "noopener");
    });

    btnShareTwitter.addEventListener("click", () => {
      const text = encodeURIComponent(getShareFormattedText());
      window.open(`https://twitter.com/intent/tweet?text=${text}`, "_blank", "noopener");
    });

    btnShareTelegram.addEventListener("click", () => {
      const text = encodeURIComponent(getShareFormattedText());
      window.open(`https://t.me/share/url?url=%20&text=${text}`, "_blank", "noopener");
    });

    btnCopyVerse.addEventListener("click", async () => {
      const text = getShareFormattedText();
      if (!text) return;
      let copied = false;
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        try {
          await navigator.clipboard.writeText(text);
          copied = true;
        } catch (e) {}
      }
      if (!copied) {
        try {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          ta.setSelectionRange(0, ta.value.length);
          copied = document.execCommand("copy");
          document.body.removeChild(ta);
        } catch (e) {}
      }
      const copyLabel = currentShareData && currentShareData.type === "hadis"
        ? "Hadis metni panoya kopyalandı"
        : "Âyet metni panoya kopyalandı";
      showToast(copied ? copyLabel : "Kopyalama başarısız oldu");
    });

    function scrollToVerseIndex(idx) {
      if (!activeSurah || !verseFeed) return;
      const clamped = Math.max(0, Math.min(verseFeed.children.length - 1, idx));
      const targetSlide = verseFeed.children[clamped];
      if (targetSlide) {
        targetSlide.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }

    // Keyboard support for vertical reader (Card mode only; strictly guarded against inputs/modals)
    window.addEventListener("keydown", (e) => {
      if (currentView !== "reader" || !activeSurah || state.readingMode === "list") return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (activeFocusModal) return;
      if (
        (noteModal && !noteModal.classList.contains("hidden")) ||
        (shareModal && !shareModal.classList.contains("hidden")) ||
        (jumpModal && !jumpModal.classList.contains("hidden")) ||
        (installGuideModal && !installGuideModal.classList.contains("hidden")) ||
        (pushPromptModal && !pushPromptModal.classList.contains("hidden")) ||
        (mobileInstallPromptModal && !mobileInstallPromptModal.classList.contains("hidden"))
      ) {
        return;
      }

      const activeEl = document.activeElement;
      if (activeEl) {
        const tag = activeEl.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          activeEl.isContentEditable ||
          (activeEl.closest && activeEl.closest("[contenteditable='true']"))
        ) {
          return;
        }
      }

      if (e.key === "ArrowDown" || e.key === "PageDown") {
        const activeSlide = verseFeed && verseFeed.children[activeVerseIdx];
        const innerBox = activeSlide ? activeSlide.querySelector(".verse-center-content") : null;
        if (innerBox && innerBox.scrollHeight > innerBox.clientHeight + 4) {
          const atBottom = innerBox.scrollTop + innerBox.clientHeight >= innerBox.scrollHeight - 4;
          if (!atBottom) {
            e.preventDefault();
            innerBox.scrollBy({ top: Math.max(90, Math.round(innerBox.clientHeight * 0.45)), behavior: "smooth" });
            return;
          }
        }
        e.preventDefault();
        scrollToVerseIndex(activeVerseIdx + 1);
      } else if (e.key === "ArrowUp" || e.key === "PageUp") {
        const activeSlide = verseFeed && verseFeed.children[activeVerseIdx];
        const innerBox = activeSlide ? activeSlide.querySelector(".verse-center-content") : null;
        if (innerBox && innerBox.scrollHeight > innerBox.clientHeight + 4) {
          const atTop = innerBox.scrollTop <= 4;
          if (!atTop) {
            e.preventDefault();
            innerBox.scrollBy({ top: -Math.max(90, Math.round(innerBox.clientHeight * 0.45)), behavior: "smooth" });
            return;
          }
        }
        e.preventDefault();
        scrollToVerseIndex(activeVerseIdx - 1);
      }
    });

    // Mouse Wheel support for vertical reader (1 notch = 1 verse smoothly)
    let wheelAccum = 0;
    let wheelLockedUntil = 0;
    verseFeed.addEventListener(
      "wheel",
      (e) => {
        if (currentView !== "reader" || !activeSurah) return;
        if (!noteModal.classList.contains("hidden") || !shareModal.classList.contains("hidden") || !jumpModal.classList.contains("hidden")) return;
        if (Math.abs(e.deltaY) < 1) return;

        // Allow inner scroll if a very long verse overflows its inner container
        const innerBox = e.target.closest ? e.target.closest(".verse-center-content") : null;
        if (innerBox && innerBox.scrollHeight > innerBox.clientHeight + 2) {
          const atTop = innerBox.scrollTop <= 1;
          const atBottom = innerBox.scrollTop + innerBox.clientHeight >= innerBox.scrollHeight - 2;
          if ((e.deltaY < 0 && !atTop) || (e.deltaY > 0 && !atBottom)) {
            return;
          }
        }

        e.preventDefault();
        const now = Date.now();
        if (now < wheelLockedUntil) return;

        wheelAccum += e.deltaY;
        if (Math.abs(wheelAccum) >= 24) {
          const dir = wheelAccum > 0 ? 1 : -1;
          wheelAccum = 0;
          wheelLockedUntil = now + 320;
          scrollToVerseIndex(activeVerseIdx + dir);
        }
      },
      { passive: false }
    );

    // Mouse Drag-to-Swipe support (click & drag up/down with left mouse button)
    let isMouseDown = false;
    let isMouseDragging = false;
    let dragStartY = 0;
    let dragStartScrollTop = 0;
    let dragStartTime = 0;
    let dragLastDeltaY = 0;
    let suppressNextClick = false;

    verseFeed.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (currentView !== "reader" || !activeSurah) return;
      if (e.target.closest && e.target.closest("button, a, input, select, textarea, .card-top-badge, .verse-note-indicator")) return;

      isMouseDown = true;
      isMouseDragging = false;
      dragStartY = e.clientY;
      dragStartScrollTop = verseFeed.scrollTop;
      dragStartTime = Date.now();
      dragLastDeltaY = 0;
    });

    window.addEventListener("mousemove", (e) => {
      if (!isMouseDown) return;
      const dy = e.clientY - dragStartY;
      dragLastDeltaY = dy;
      if (!isMouseDragging && Math.abs(dy) >= 6) {
        isMouseDragging = true;
        verseFeed.classList.add("is-dragging");
        if (window.getSelection) {
          const sel = window.getSelection();
          if (sel && sel.removeAllRanges) sel.removeAllRanges();
        }
      }
      if (isMouseDragging) {
        verseFeed.scrollTop = dragStartScrollTop - dy;
      }
    });

    function finishMouseDrag() {
      if (!isMouseDown) return;
      const wasDragging = isMouseDragging;
      const dy = dragLastDeltaY;
      const elapsed = Date.now() - dragStartTime;

      isMouseDown = false;
      isMouseDragging = false;
      verseFeed.classList.remove("is-dragging");

      if (!wasDragging) return;
      suppressNextClick = true;
      setTimeout(() => {
        suppressNextClick = false;
      }, 60);

      const isQuickFlick = elapsed < 260 && Math.abs(dy) >= 22;
      if (dy <= -48 || (isQuickFlick && dy < 0)) {
        scrollToVerseIndex(activeVerseIdx + 1);
      } else if (dy >= 48 || (isQuickFlick && dy > 0)) {
        scrollToVerseIndex(activeVerseIdx - 1);
      } else {
        scrollToVerseIndex(activeVerseIdx);
      }
    }

    window.addEventListener("mouseup", finishMouseDrag);
    window.addEventListener("blur", finishMouseDrag);

    verseFeed.addEventListener(
      "click",
      (e) => {
        if (suppressNextClick) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true
    );

    window.addEventListener("resize", () => {
      if (currentView === "reader") {
        enforceVerseFontConsistency();
      }
    });
  }

  // ==================== TOPICS & TEFEKKÜR (DYNAMIC REAL DATA) ====================
  const CURATED_TOPICS = [
    {
      id: "huzur",
      emoji: "🌿",
      title: "Huzur & Daralma",
      subtitle: "Kalbe sekînet ve zor zamanlarda teselli",
      verses: [[13, 28], [94, 5], [94, 6], [2, 286], [65, 7], [9, 40], [48, 4], [3, 139]],
      hadiths: [31, 50, 75, 127, 190, 996]
    },
    {
      id: "sabir",
      emoji: "⛰️",
      title: "Sabır & Metanet",
      subtitle: "İmtihan karşısında sebat ve direnç",
      verses: [[2, 153], [2, 155], [2, 156], [3, 200], [16, 127], [39, 10], [42, 43], [103, 3]],
      hadiths: [25, 240, 595, 596, 597, 1032]
    },
    {
      id: "sukur",
      emoji: "☀️",
      title: "Şükür & Nimet",
      subtitle: "Nimetleri fark etmek ve hamd bilinci",
      verses: [[14, 7], [2, 152], [16, 18], [16, 114], [27, 40], [31, 12], [34, 13], [55, 13]],
      hadiths: [82, 181, 261, 265, 266, 311]
    },
    {
      id: "umut",
      emoji: "✨",
      title: "Umut & Tevekkül",
      subtitle: "Allah’a güvenmek ve ümidi diri tutmak",
      verses: [[39, 53], [12, 87], [65, 3], [3, 159], [3, 173], [9, 51], [2, 216], [93, 4]],
      hadiths: [68, 136, 222, 223, 285, 659]
    },
    {
      id: "dua",
      emoji: "🤲",
      title: "Dua & Yakınlık",
      subtitle: "Rabbine yönelmek ve gönülden yakarış",
      verses: [[2, 186], [40, 60], [7, 55], [25, 77], [2, 201], [3, 8], [14, 40], [21, 87]],
      hadiths: [34, 52, 85, 141, 148, 241]
    },
    {
      id: "aile",
      emoji: "🏡",
      title: "Aile & Anne-Baba",
      subtitle: "Yuva huzuru, şefkat ve anne-baba hakkı",
      verses: [[17, 23], [17, 24], [31, 14], [30, 21], [25, 74], [4, 36], [46, 15], [66, 6]],
      hadiths: [23, 244, 720, 724, 765, 767]
    },
    {
      id: "rizik",
      emoji: "🌾",
      title: "Rızık & Bereket",
      subtitle: "Helâl kazanç, infak ve bereketin sırrı",
      verses: [[11, 6], [65, 2], [65, 3], [51, 58], [29, 60], [2, 261], [34, 39], [62, 10]],
      hadiths: [83, 106, 169, 377, 521, 524]
    },
    {
      id: "merhamet",
      emoji: "🤍",
      title: "Merhamet & Af",
      subtitle: "Bağışlayıcılık, şefkat ve gönül genişliği",
      verses: [[7, 156], [6, 54], [21, 107], [24, 22], [42, 40], [3, 134], [7, 199], [41, 34]],
      hadiths: [70, 90, 159, 224, 566, 620]
    },
    {
      id: "ahlak",
      emoji: "🌸",
      title: "Güzel Ahlâk",
      subtitle: "Edep, tevazu, doğruluk ve emanet bilinci",
      verses: [[68, 4], [49, 11], [49, 12], [31, 18], [31, 19], [16, 90], [17, 53], [25, 63]],
      hadiths: [154, 549, 598, 599, 621, 622]
    },
    {
      id: "tevbe",
      emoji: "🌙",
      title: "Tevbe & Yenilenme",
      subtitle: "Hatalardan dönüş ve yeni bir başlangıç",
      verses: [[66, 8], [25, 70], [4, 110], [11, 3], [3, 135], [39, 53], [20, 82], [2, 222]],
      hadiths: [9, 124, 211, 398, 400, 555]
    }
  ];

  function resolveTopicVerses(topic) {
    const out = [];
    const seen = new Set();
    (topic.verses || []).forEach(([surahId, vNum]) => {
      const surah = SURAHS.find((s) => s.id === surahId);
      if (!surah) return;
      const target = String(vNum);
      const vIdx = surah.verses.findIndex((v) => {
        const vn = String(v.verseNumber);
        return vn === target || vn.split(",").map((p) => p.trim()).includes(target);
      });
      if (vIdx < 0) return;
      const dedupKey = `${surahId}:${vIdx}`;
      if (seen.has(dedupKey)) return;
      seen.add(dedupKey);
      out.push({ surah, verse: surah.verses[vIdx], vIdx });
    });
    return out;
  }

  function resolveTopicHadiths(topic) {
    const out = [];
    (topic.hadiths || []).forEach((hid) => {
      const hIdx = HADISLER.findIndex((h) => h.id === hid);
      if (hIdx >= 0) {
        out.push({ hadis: HADISLER[hIdx], hIdx });
      }
    });
    return out;
  }

  function renderTopicsView() {
    if (!topicsGrid) return;
    const fragment = document.createDocumentFragment();
    CURATED_TOPICS.forEach((topic) => {
      const vCount = resolveTopicVerses(topic).length;
      const hCount = resolveTopicHadiths(topic).length;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "topic-card";
      card.dataset.topicId = topic.id;
      card.innerHTML = `
        <span class="topic-card-emoji" aria-hidden="true">${topic.emoji}</span>
        <div class="topic-card-body">
          <h3 class="topic-card-title">${topic.title}</h3>
          <p class="topic-card-sub">${topic.subtitle}</p>
          <span class="topic-card-counts">${vCount} Âyet • ${hCount} Hadis</span>
        </div>
        <span class="menu-card-wide-arrow" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>
        </span>
      `;
      card.addEventListener("click", () => {
        activeTopicId = topic.id;
        activeTopicTab = "verses";
        navigateTo("topic-detail");
      });
      fragment.appendChild(card);
    });
    topicsGrid.innerHTML = "";
    topicsGrid.appendChild(fragment);
  }

  function renderTopicDetailView() {
    if (!topicDetailList) return;
    const topic = CURATED_TOPICS.find((t) => t.id === activeTopicId) || CURATED_TOPICS[0];
    if (!topic) return;

    const verses = resolveTopicVerses(topic);
    const hadiths = resolveTopicHadiths(topic);

    if (tabTopicVerses) {
      tabTopicVerses.textContent = `Âyetler (${verses.length})`;
      tabTopicVerses.classList.toggle("active", activeTopicTab === "verses");
      tabTopicVerses.setAttribute("aria-selected", activeTopicTab === "verses" ? "true" : "false");
    }
    if (tabTopicHadiths) {
      tabTopicHadiths.textContent = `Hadisler (${hadiths.length})`;
      tabTopicHadiths.classList.toggle("active", activeTopicTab === "hadiths");
      tabTopicHadiths.setAttribute("aria-selected", activeTopicTab === "hadiths" ? "true" : "false");
    }

    const wrap = document.createElement("div");
    wrap.className = "topic-detail-list-inner";

    if (activeTopicTab === "verses") {
      verses.forEach(({ surah, verse, vIdx }) => {
        const vKey = makeVerseKey(surah.id, verse.verseNumber);
        const isSaved = !!state.savedVerses[vKey];
        const existingNote = state.savedNotes[vKey];

        const card = document.createElement("article");
        card.className = "topic-entry-card";
        card.innerHTML = `
          <div class="topic-entry-head">
            <span class="topic-entry-ref">${surah.id}. ${surah.name} Sûresi • ${verse.verseNumber}. Âyet</span>
          </div>
          <p class="topic-entry-text"></p>
          <div class="list-verse-note-preview ${existingNote ? "" : "hidden"}" data-note-preview="${vKey}"></div>
          <div class="topic-entry-footer">
            <div class="topic-entry-actions" role="group" aria-label="Âyet İşlemleri">
              <button type="button" class="list-action-btn btn-topic-save ${isSaved ? "active" : ""}" data-save-key="${vKey}">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>
                <span class="card-action-label">${isSaved ? "Kaydedildi" : "Kaydet"}</span>
              </button>
              <button type="button" class="list-action-btn btn-topic-note ${existingNote ? "active" : ""}" data-note-key="${vKey}">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                <span class="card-action-label">${existingNote ? "Not Var" : "Not Al"}</span>
              </button>
              <button type="button" class="list-action-btn btn-topic-share">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>
                <span>Paylaş</span>
              </button>
            </div>
            <button type="button" class="topic-go-btn btn-topic-go-surah">Sûrede Gör ›</button>
          </div>
        `;

        card.querySelector(".topic-entry-text").textContent = verse.text;
        const notePrev = card.querySelector(".list-verse-note-preview");
        if (notePrev) {
          if (existingNote) notePrev.textContent = `📝 Notunuz: “${existingNote.note.slice(0, 80)}”`;
          notePrev.addEventListener("click", () => openNoteModal(surah, verse, vIdx));
        }

        const saveBtn = card.querySelector(".btn-topic-save");
        saveBtn.addEventListener("click", () => toggleSaveVerse(surah, verse, saveBtn));
        card.querySelector(".btn-topic-note").addEventListener("click", () => openNoteModal(surah, verse, vIdx));
        card.querySelector(".btn-topic-share").addEventListener("click", () => openShareModal(surah, verse));
        card.querySelector(".btn-topic-go-surah").addEventListener("click", () => openSurahReader(surah.id, vIdx));

        wrap.appendChild(card);
      });
    } else {
      hadiths.forEach(({ hadis, hIdx }) => {
        const isSaved = !!state.savedHadiths[String(hadis.id)];
        const card = document.createElement("article");
        card.className = "topic-entry-card";
        card.innerHTML = `
          <div class="topic-entry-head">
            <span class="topic-entry-ref">${hadis.title} • ${hadis.subTopic}</span>
          </div>
          <p class="topic-entry-text"></p>
          <div class="hadis-meta-card" aria-label="Hadis Kaynak ve Râvî Bilgileri"></div>
          <div class="topic-entry-footer">
            <div class="topic-entry-actions" role="group" aria-label="Hadis İşlemleri">
              <button type="button" class="list-action-btn btn-topic-hadis-save ${isSaved ? "active" : ""}">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>
                <span class="card-action-label">${isSaved ? "Kaydedildi" : "Kaydet"}</span>
              </button>
              <button type="button" class="list-action-btn btn-topic-hadis-share">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>
                <span>Paylaş</span>
              </button>
            </div>
            <button type="button" class="topic-go-btn btn-topic-go-hadis">Hadise Git ›</button>
          </div>
        `;

        const textEl = card.querySelector(".topic-entry-text");
        if (hadis.narrator) {
          const spNar = document.createElement("span");
          spNar.className = "hadis-narrator";
          spNar.textContent = hadis.narrator + " ";
          textEl.appendChild(spNar);
        }
        const spQ = document.createElement("span");
        spQ.className = "hadis-quote";
        spQ.textContent = hadis.quote || hadis.fullText;
        textEl.appendChild(spQ);

        renderHadisMetaPanel(card.querySelector(".hadis-meta-card"), hadis);

        const saveBtn = card.querySelector(".btn-topic-hadis-save");
        saveBtn.addEventListener("click", () => toggleSaveHadis(hadis, saveBtn));
        card.querySelector(".btn-topic-hadis-share").addEventListener("click", () => openHadisShareModal(hadis));
        card.querySelector(".btn-topic-go-hadis").addEventListener("click", () => {
          state.lastHadisIndex = hIdx;
          saveState();
          navigateTo("hadis");
          renderHadisView(hIdx);
        });

        wrap.appendChild(card);
      });
    }

    topicDetailList.innerHTML = "";
    topicDetailList.appendChild(wrap);
    topicDetailList.scrollTop = 0;
  }

  // ==================== FULL QURAN & HADITH SEARCH ====================
  const TR_SEARCH_SUGGESTIONS = ["Sabır", "Şükür", "Huzur", "Rızık", "Dua", "Anne-Baba", "Merhamet", "Tevekkül"];

  function normalizeTrStrict(str) {
    return String(str || "")
      .normalize("NFC")
      .toLocaleLowerCase("tr-TR")
      .replace(/\u0307/g, "")
      .replace(/â/g, "a")
      .replace(/î/g, "i")
      .replace(/û/g, "u")
      .replace(/ê/g, "e")
      .replace(/ô/g, "o")
      .replace(/\u0302/g, "");
  }

  function normalizeSurahKey(str) {
    return normalizeTrStrict(str)
      .replace(/['’‘`´]/g, "")
      .replace(/[-–—]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeTrFold(str) {
    return normalizeTrStrict(str)
      .replace(/['’‘`´]/g, "")
      .replace(/ı/g, "i")
      .replace(/ğ/g, "g")
      .replace(/ü/g, "u")
      .replace(/ş/g, "s")
      .replace(/ö/g, "o")
      .replace(/ç/g, "c")
      .replace(/[^\p{L}\p{N}\s:]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function buildTurkishTokenRegex(tokens) {
    const classMap = {
      a: "[aâAÂ]",
      e: "[eêEÊ]",
      i: "[iİıIîÎ]",
      ı: "[ıIiİîÎ]",
      g: "[gğGĞ]",
      ğ: "[ğgĞG]",
      u: "[uüûUÜÛ]",
      ü: "[üuÜUûÛ]",
      s: "[sşSŞ]",
      ş: "[şsŞS]",
      o: "[oöôOÖÔ]",
      ö: "[öoÖOôÔ]",
      c: "[cçCÇ]",
      ç: "[çcÇC]"
    };
    const patterns = tokens
      .filter((t) => t.length >= 2)
      .map((token) =>
        Array.from(normalizeTrStrict(token))
          .map((ch) => classMap[ch] || escapeRegExp(ch))
          .join("")
      );
    if (patterns.length === 0) return null;
    return new RegExp(`(${patterns.join("|")})`, "g");
  }

  function ensureSearchIndex() {
    if (cachedSearchIndex && cachedSearchIndex.sourceRef === SURAHS) {
      return cachedSearchIndex.items;
    }
    const items = [];
    for (let sIdx = 0; sIdx < SURAHS.length; sIdx++) {
      const surah = SURAHS[sIdx];
      const surahStrict = normalizeTrStrict(surah.name);
      const surahFold = normalizeTrFold(surah.name);
      for (let vIdx = 0; vIdx < surah.verses.length; vIdx++) {
        const verse = surah.verses[vIdx];
        items.push({
          surahId: surah.id,
          surahName: surah.name,
          surahStrict,
          surahFold,
          verseNumber: verse.verseNumber,
          verseIdx: vIdx,
          text: verse.text,
          strictText: normalizeTrStrict(verse.text),
          foldText: normalizeTrFold(verse.text)
        });
      }
    }
    cachedSearchIndex = { sourceRef: SURAHS, items };
    return items;
  }

  function ensureHadisSearchIndex() {
    if (cachedHadisSearchIndex && cachedHadisSearchIndex.sourceRef === HADISLER) {
      return cachedHadisSearchIndex.items;
    }
    const items = [];
    for (let i = 0; i < HADISLER.length; i++) {
      const h = HADISLER[i];
      const searchable = `${h.fullText || ""} ${h.subTopic || ""} ${h.mainTopic || ""} ${h.source || ""}`;
      items.push({
        hadis: h,
        hIdx: i,
        strictText: normalizeTrStrict(searchable),
        foldText: normalizeTrFold(searchable)
      });
    }
    cachedHadisSearchIndex = { sourceRef: HADISLER, items };
    return items;
  }

  function findHadisSearchMatches(rawQuery) {
    const q = String(rawQuery || "").trim();
    if (!q) return [];
    const qStrict = normalizeTrStrict(q);
    const qFold = normalizeTrFold(q);
    const foldTokens = qFold.split(" ").filter((t) => t.length >= 2);
    if (foldTokens.length === 0) return [];
    const strictTokens = qStrict.split(/[\s-]+/).filter((t) => t.length >= 2);

    const index = ensureHadisSearchIndex();
    const matches = [];
    for (let i = 0; i < index.length; i++) {
      const item = index[i];
      let allMatch = true;
      for (let t = 0; t < foldTokens.length; t++) {
        if (!item.foldText.includes(foldTokens[t])) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) continue;
      let score = 10;
      if (item.foldText.includes(qFold)) score += 30;
      if (item.strictText.includes(qStrict)) score += 50;
      else if (strictTokens.every((st) => item.strictText.includes(st))) score += 20;
      matches.push({ item, score });
    }
    matches.sort((a, b) => b.score - a.score || a.item.hIdx - b.item.hIdx);
    return matches;
  }

  function parseVerseRefQuery(raw) {
    const numMatch = raw.trim().match(/^(\d{1,3})\s*[:./\s]\s*(\d{1,3})$/);
    if (numMatch) {
      return { surahId: Number(numMatch[1]), verseNum: String(Number(numMatch[2])) };
    }
    const nameMatch = raw.trim().match(/^([^\d:./]+?)\s+(\d{1,3})$/);
    if (nameMatch) {
      return { surahQueryFold: normalizeTrFold(nameMatch[1]), verseNum: String(Number(nameMatch[2])) };
    }
    return null;
  }

  function findVerseSearchMatches(rawQuery) {
    const q = String(rawQuery || "").trim();
    if (!q) return { mode: "empty", matches: [] };

    const index = ensureSearchIndex();
    const refParsed = parseVerseRefQuery(q);
    const directMatches = [];
    const seenKeys = new Set();

    if (refParsed) {
      for (let i = 0; i < index.length; i++) {
        const item = index[i];
        const verseNumStr = String(item.verseNumber);
        const verseMatch =
          verseNumStr === refParsed.verseNum ||
          verseNumStr.split(",").map((p) => p.trim()).includes(refParsed.verseNum);
        if (!verseMatch) continue;
        const surahMatch = refParsed.surahId
          ? item.surahId === refParsed.surahId
          : (item.surahFold.includes(refParsed.surahQueryFold) ||
             item.surahFold.replace(/\s+/g, "").includes(refParsed.surahQueryFold.replace(/\s+/g, "")));
        if (surahMatch) {
          const key = `${item.surahId}:${item.verseIdx}`;
          seenKeys.add(key);
          directMatches.push({ item, isDirectRef: true, score: 1000 });
        }
      }
    }

    const qStrict = normalizeTrStrict(q);
    const qSurahKey = normalizeSurahKey(q);
    const qSurahCompact = qSurahKey.replace(/\s+/g, "");
    const qFold = normalizeTrFold(q);
    const qFoldCompact = qFold.replace(/\s+/g, "");
    const foldTokens = qFold.split(" ").filter((t) => t.length >= 2);
    const strictTokens = qStrict.split(/[\s-]+/).filter((t) => t.length >= 2);

    let surahMatches = [];
    if (!refParsed && qSurahKey.length >= 2) {
      const strictSurahs = SURAHS.filter((s) => {
        const sKey = normalizeSurahKey(s.name);
        const sCompact = sKey.replace(/\s+/g, "");
        return (
          sKey.includes(qSurahKey) ||
          sCompact.includes(qSurahCompact) ||
          `${sKey} suresi`.includes(qSurahKey)
        );
      });
      if (strictSurahs.length > 0) {
        surahMatches = strictSurahs;
      } else if (qFold.length >= 2) {
        surahMatches = SURAHS.filter((s) => {
          const sFold = normalizeTrFold(s.name);
          const sFoldCompact = sFold.replace(/\s+/g, "");
          return (
            sFold.includes(qFold) ||
            sFoldCompact.includes(qFoldCompact) ||
            `${sFold} suresi`.includes(qFold)
          );
        });
      }
    }

    const textMatches = [];
    if (foldTokens.length > 0 && !refParsed) {
      for (let i = 0; i < index.length; i++) {
        const item = index[i];
        let allFoldMatch = true;
        for (let t = 0; t < foldTokens.length; t++) {
          if (!item.foldText.includes(foldTokens[t])) {
            allFoldMatch = false;
            break;
          }
        }
        if (!allFoldMatch) continue;

        let score = 10;
        if (item.foldText.includes(qFold)) score += 30;
        if (item.strictText.includes(qStrict)) score += 50;
        else if (strictTokens.every((st) => item.strictText.includes(st))) score += 20;

        const key = `${item.surahId}:${item.verseIdx}`;
        if (!seenKeys.has(key)) {
          textMatches.push({ item, isDirectRef: false, score });
        }
      }
      textMatches.sort((a, b) => b.score - a.score || a.item.surahId - b.item.surahId || a.item.verseIdx - b.item.verseIdx);
    }

    const combined = directMatches.concat(textMatches);
    return {
      mode: combined.length === 0 && surahMatches.length === 0 && !refParsed && foldTokens.length === 0 ? "too-short" : "results",
      surahMatches,
      matches: combined,
      highlightTokens: refParsed ? [] : (strictTokens.length > 0 ? strictTokens : foldTokens)
    };
  }

  function appendHighlightedText(parentEl, text, regex) {
    if (!regex) {
      parentEl.textContent = text;
      return;
    }
    regex.lastIndex = 0;
    let lastIndex = 0;
    let match;
    let guard = 0;
    while ((match = regex.exec(text)) !== null && guard < 120) {
      guard++;
      if (match[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      if (match.index > lastIndex) {
        parentEl.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      const mark = document.createElement("mark");
      mark.className = "search-hit";
      mark.textContent = match[0];
      parentEl.appendChild(mark);
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) {
      parentEl.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  function renderSearchView() {
    if (!globalSearchInput) return;
    globalSearchInput.value = globalSearchQuery;
    if (btnClearGlobalSearch) {
      btnClearGlobalSearch.classList.toggle("hidden", globalSearchQuery.trim().length === 0);
    }
    executeGlobalSearch();
    setTimeout(() => {
      try {
        globalSearchInput.focus();
      } catch (e) {}
    }, 90);
  }

  function executeGlobalSearch() {
    if (!searchResultsContainer) return;
    const raw = globalSearchQuery.trim();
    if (!raw) {
      if (searchStatusRow) searchStatusRow.classList.add("hidden");
      if (searchTabsBar) searchTabsBar.classList.add("hidden");
      renderSearchEmptyIntro();
      return;
    }

    const { mode, surahMatches = [], matches, highlightTokens } = findVerseSearchMatches(raw);
    const hadisMatches = findHadisSearchMatches(raw);
    const verseTotalCount = surahMatches.length + matches.length;

    if (mode === "too-short" && hadisMatches.length === 0) {
      if (searchStatusRow) searchStatusRow.classList.add("hidden");
      if (searchTabsBar) searchTabsBar.classList.add("hidden");
      searchResultsContainer.innerHTML = "";
      const card = document.createElement("div");
      card.className = "search-intro-card";
      const p = document.createElement("p");
      p.className = "search-intro-desc";
      p.style.marginBottom = "0";
      p.textContent = "Arama için en az 2 harf yazın veya 2:255 gibi sûre:âyet numarası girin.";
      card.appendChild(p);
      searchResultsContainer.appendChild(card);
      return;
    }

    if (searchTabsBar) {
      searchTabsBar.classList.remove("hidden");
    }
    if (tabSearchVerses) {
      tabSearchVerses.textContent = `Âyetler (${verseTotalCount})`;
      tabSearchVerses.classList.toggle("active", globalSearchTab === "verses");
      tabSearchVerses.setAttribute("aria-selected", globalSearchTab === "verses" ? "true" : "false");
    }
    if (tabSearchHadiths) {
      tabSearchHadiths.textContent = `Hadisler (${hadisMatches.length})`;
      tabSearchHadiths.classList.toggle("active", globalSearchTab === "hadiths");
      tabSearchHadiths.setAttribute("aria-selected", globalSearchTab === "hadiths" ? "true" : "false");
    }

    globalSearchResults = matches;
    const highlightRegex = buildTurkishTokenRegex(highlightTokens);
    searchResultsContainer.innerHTML = "";

    if (globalSearchTab === "hadiths") {
      if (searchStatusRow && searchStatusText) {
        searchStatusRow.classList.remove("hidden");
        if (hadisMatches.length === 0) {
          searchStatusText.textContent = "Eşleşen hadis bulunamadı";
        } else if (hadisMatches.length > globalSearchLimit) {
          searchStatusText.textContent = `${hadisMatches.length} hadiste bulundu (ilk ${globalSearchLimit} gösteriliyor)`;
        } else {
          searchStatusText.textContent = `${hadisMatches.length} hadiste bulundu`;
        }
      }

      if (hadisMatches.length === 0) {
        const card = document.createElement("div");
        card.className = "search-intro-card";
        const title = document.createElement("h4");
        title.className = "search-intro-title";
        title.textContent = "Hadis Bulunamadı";
        const p = document.createElement("p");
        p.className = "search-intro-desc";
        p.style.marginBottom = "0";
        p.textContent = `“${raw}” ifadesiyle eşleşen bir hadis bulunamadı. Âyetler sekmesini inceleyebilir veya farklı bir kelime deneyebilirsiniz.`;
        card.appendChild(title);
        card.appendChild(p);
        searchResultsContainer.appendChild(card);
        return;
      }

      const fragment = document.createDocumentFragment();
      const visibleH = hadisMatches.slice(0, globalSearchLimit);
      visibleH.forEach(({ item }) => {
        const h = item.hadis;
        const card = document.createElement("button");
        card.type = "button";
        card.className = "search-result-card";

        const topRow = document.createElement("div");
        topRow.className = "search-result-top";

        const refWrap = document.createElement("span");
        refWrap.className = "search-result-ref";
        appendHighlightedText(refWrap, `${h.title} • ${h.subTopic}`, highlightRegex);

        const goSpan = document.createElement("span");
        goSpan.className = "search-result-go";
        goSpan.textContent = "Hadise Git ›";

        topRow.appendChild(refWrap);
        topRow.appendChild(goSpan);

        const textEl = document.createElement("p");
        textEl.className = "search-result-text";
        appendHighlightedText(textEl, h.fullText, highlightRegex);

        card.appendChild(topRow);
        card.appendChild(textEl);

        card.addEventListener("click", () => {
          state.lastHadisIndex = item.hIdx;
          saveState();
          navigateTo("hadis");
          renderHadisView(item.hIdx);
        });

        fragment.appendChild(card);
      });

      if (hadisMatches.length > globalSearchLimit) {
        const moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "search-load-more-btn";
        moreBtn.textContent = `Daha Fazla Göster (Kalan: ${hadisMatches.length - globalSearchLimit})`;
        moreBtn.addEventListener("click", () => {
          globalSearchLimit += 40;
          executeGlobalSearch();
        });
        fragment.appendChild(moreBtn);
      }

      searchResultsContainer.appendChild(fragment);
      return;
    }

    // Verses tab
    if (searchStatusRow && searchStatusText) {
      searchStatusRow.classList.remove("hidden");
      if (surahMatches.length === 0 && matches.length === 0) {
        searchStatusText.textContent = "Eşleşen sûre veya âyet bulunamadı";
      } else if (surahMatches.length > 0 && matches.length === 0) {
        searchStatusText.textContent = `${surahMatches.length} sûre bulundu`;
      } else if (surahMatches.length > 0 && matches.length > globalSearchLimit) {
        searchStatusText.textContent = `${surahMatches.length} sûre ve ${matches.length} âyette bulundu (ilk ${globalSearchLimit} âyet gösteriliyor)`;
      } else if (surahMatches.length > 0) {
        searchStatusText.textContent = `${surahMatches.length} sûre ve ${matches.length} âyette bulundu`;
      } else if (matches.length > globalSearchLimit) {
        searchStatusText.textContent = `${matches.length} âyette bulundu (ilk ${globalSearchLimit} gösteriliyor)`;
      } else {
        searchStatusText.textContent = `${matches.length} âyette bulundu`;
      }
    }

    if (surahMatches.length === 0 && matches.length === 0) {
      const card = document.createElement("div");
      card.className = "search-intro-card";
      const title = document.createElement("h4");
      title.className = "search-intro-title";
      title.textContent = "Sonuç Bulunamadı";
      const p = document.createElement("p");
      p.className = "search-intro-desc";
      p.style.marginBottom = "0";
      p.textContent = `“${raw}” ifadesiyle eşleşen bir sûre veya âyet bulunamadı. Farklı bir kelime veya 2:255 gibi referans deneyebilirsiniz.`;
      card.appendChild(title);
      card.appendChild(p);
      searchResultsContainer.appendChild(card);
      return;
    }

    const fragment = document.createDocumentFragment();

    surahMatches.forEach((surah) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "search-result-card is-direct-ref";

      const topRow = document.createElement("div");
      topRow.className = "search-result-top";

      const refWrap = document.createElement("span");
      refWrap.className = "search-result-ref";
      refWrap.textContent = `${surah.id}. ${surah.name} Sûresi`;
      const pill = document.createElement("span");
      pill.className = "search-direct-pill";
      pill.textContent = "Sûre";
      refWrap.appendChild(pill);

      const goSpan = document.createElement("span");
      goSpan.className = "search-result-go";
      goSpan.textContent = "Aç ›";

      topRow.appendChild(refWrap);
      topRow.appendChild(goSpan);

      const textEl = document.createElement("p");
      textEl.className = "search-result-text";
      textEl.textContent = `${surah.revelationType} • ${surah.totalVerses} Âyet`;

      card.appendChild(topRow);
      card.appendChild(textEl);

      card.addEventListener("click", () => {
        openSurahReader(surah.id, 0);
      });

      fragment.appendChild(card);
    });

    const visible = matches.slice(0, globalSearchLimit);

    visible.forEach(({ item, isDirectRef }) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = `search-result-card${isDirectRef ? " is-direct-ref" : ""}`;

      const topRow = document.createElement("div");
      topRow.className = "search-result-top";

      const refWrap = document.createElement("span");
      refWrap.className = "search-result-ref";
      refWrap.textContent = `${item.surahId}. ${item.surahName} Sûresi • ${item.verseNumber}. Âyet`;
      if (isDirectRef) {
        const pill = document.createElement("span");
        pill.className = "search-direct-pill";
        pill.textContent = "Doğrudan Âyet";
        refWrap.appendChild(pill);
      }

      const goSpan = document.createElement("span");
      goSpan.className = "search-result-go";
      goSpan.textContent = "Oku ›";

      topRow.appendChild(refWrap);
      topRow.appendChild(goSpan);

      const textEl = document.createElement("p");
      textEl.className = "search-result-text";
      appendHighlightedText(textEl, item.text, highlightRegex);

      card.appendChild(topRow);
      card.appendChild(textEl);

      card.addEventListener("click", () => {
        openSurahReader(item.surahId, item.verseIdx);
      });

      fragment.appendChild(card);
    });

    if (matches.length > globalSearchLimit) {
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "search-load-more-btn";
      moreBtn.textContent = `Daha Fazla Göster (Kalan: ${matches.length - globalSearchLimit})`;
      moreBtn.addEventListener("click", () => {
        globalSearchLimit += 40;
        executeGlobalSearch();
      });
      fragment.appendChild(moreBtn);
    }

    searchResultsContainer.appendChild(fragment);
  }

  function renderSearchEmptyIntro() {
    searchResultsContainer.innerHTML = "";
    const card = document.createElement("div");
    card.className = "search-intro-card";

    const title = document.createElement("h4");
    title.className = "search-intro-title";
    title.textContent = "Tüm Kur'an Meali İçinde Ara";

    const desc = document.createElement("p");
    desc.className = "search-intro-desc";
    desc.textContent = "İstediğiniz kelimeyi yazabilir veya “2:255”, “Bakara 255” gibi doğrudan sûre ve âyet numarasına gidebilirsiniz.";

    const chipsWrap = document.createElement("div");
    chipsWrap.className = "search-chips-wrap";
    TR_SEARCH_SUGGESTIONS.forEach((word) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "search-chip";
      chip.textContent = word;
      chip.addEventListener("click", () => {
        globalSearchQuery = word;
        if (globalSearchInput) globalSearchInput.value = word;
        if (btnClearGlobalSearch) btnClearGlobalSearch.classList.remove("hidden");
        globalSearchLimit = 60;
        executeGlobalSearch();
      });
      chipsWrap.appendChild(chip);
    });

    card.appendChild(title);
    card.appendChild(desc);
    card.appendChild(chipsWrap);
    searchResultsContainer.appendChild(card);
  }

  function openSearchView(initialQuery, options = {}) {
    if (typeof initialQuery === "string") {
      globalSearchQuery = initialQuery;
      globalSearchLimit = 60;
    }
    navigateTo("search", true, options);
  }

  // ==================== PWA INSTALL & SERVICE WORKER ====================
  function isNativeWrappedApp() {
    try {
      if (window.Capacitor) {
        if (typeof window.Capacitor.isNativePlatform === "function") {
          return window.Capacitor.isNativePlatform();
        }
        return true;
      }
      if (window.cordova || window.ReactNativeWebView) return true;
      if (document.referrer && document.referrer.startsWith("android-app://")) return true;
    } catch (e) {}
    return false;
  }

  function isRunningAsInstalledApp() {
    try {
      if (isNativeWrappedApp()) return true;
      if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true;
      if (window.navigator.standalone === true) return true;
      if (document.referrer && document.referrer.startsWith("android-app://")) return true;
    } catch (e) {}
    return false;
  }

  function isRunningStandalone() {
    return isRunningAsInstalledApp();
  }

  function getDevicePlatform() {
    const ua = navigator.userAgent || "";
    const isIOS =
      /iPad|iPhone|iPod/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (isIOS) return "ios";
    if (/Android/i.test(ua)) return "android";
    return "desktop";
  }

  function switchInstallTab(platform) {
    const isIosTab = platform === "ios";
    const isDesktopTab = platform === "desktop";
    const isAndroidTab = !isIosTab && !isDesktopTab;
    if (tabInstallAndroid) {
      tabInstallAndroid.classList.toggle("active", isAndroidTab);
      tabInstallAndroid.setAttribute("aria-selected", String(isAndroidTab));
    }
    if (tabInstallIos) {
      tabInstallIos.classList.toggle("active", isIosTab);
      tabInstallIos.setAttribute("aria-selected", String(isIosTab));
    }
    if (installPanelAndroid) installPanelAndroid.classList.toggle("hidden", !isAndroidTab);
    if (installPanelIos) installPanelIos.classList.toggle("hidden", !isIosTab);
    if (installPanelDesktop) installPanelDesktop.classList.toggle("hidden", !isDesktopTab);

    if (installHeroBadge) {
      installHeroBadge.textContent = isDesktopTab ? "Masaüstü Uygulaması" : "Mobil Uygulama";
    }
    if (installHeroSub) {
      installHeroSub.textContent = isDesktopTab
        ? "Mağaza gerekmeden saniyeler içinde bilgisayarınıza kurun"
        : "Mağaza gerekmeden saniyeler içinde telefonunuza kurun";
    }
  }

  function openInstallModal(platform, options = {}) {
    if (!installGuideModal || isRunningAsInstalledApp()) return;
    const targetPlatform = platform || getDevicePlatform();
    const wasHidden = installGuideModal.classList.contains("hidden");
    switchInstallTab(targetPlatform);
    if (installNativeWrap) {
      installNativeWrap.classList.toggle("hidden", !deferredInstallPrompt);
    }
    if (installDesktopNativeWrap) {
      installDesktopNativeWrap.classList.toggle("hidden", !deferredInstallPrompt);
    }
    installGuideModal.classList.remove("hidden");
    if (wasHidden && !options.reuseHistorySlot) pushUiHistoryStep({ modal: "install-guide" });
    activateModalFocus(installGuideModal, btnCloseInstallModal);
  }

  function closeInstallModal(options = {}) {
    if (!installGuideModal) return;
    const wasOpen = !installGuideModal.classList.contains("hidden");
    installGuideModal.classList.add("hidden");
    if (wasOpen) releaseModalFocus(installGuideModal);
    if (wasOpen && !options.fromPopState) popUiHistoryStep();
  }

  async function triggerNativeInstall() {
    const platform = getDevicePlatform();
    if (!deferredInstallPrompt) {
      openInstallModal(platform);
      return;
    }
    try {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      if (installNativeWrap) installNativeWrap.classList.add("hidden");
      if (installDesktopNativeWrap) installDesktopNativeWrap.classList.add("hidden");
      if (choice && choice.outcome === "accepted") {
        closeInstallModal();
        showToast(platform === "desktop" ? "Uygulama bilgisayarınıza ekleniyor..." : "Uygulama ana ekranınıza ekleniyor...");
      }
    } catch (e) {
      openInstallModal(platform);
    }
  }

  function isInAppBrowser() {
    if (isRunningStandalone()) return false;
    const ua = navigator.userAgent || "";
    return /FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|Twitter|LinkedInApp|TikTok|BytedanceWebview|Musical_ly|; wv\)/i.test(ua);
  }

  function defaultOnboardingState() {
    return {
      visitDays: [],
      sessionCount: 0,
      versesReadCount: 0,
      hadithsReadCount: 0,
      hasSavedItem: false,
      hasAddedNote: false,
      hasSharedCard: false,
      installDismissCount: 0,
      installLastDismissedAt: 0,
      installAccepted: false,
      pushDismissCount: 0,
      pushLastDismissedAt: 0,
      pushGranted: false,
      standalonePushAsked: false
    };
  }

  function loadOnboardingState() {
    const base = defaultOnboardingState();
    try {
      const raw = localStorage.getItem(RK_ONBOARDING_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return Object.assign(base, parsed, {
            visitDays: Array.isArray(parsed.visitDays) ? parsed.visitDays : []
          });
        }
      }
    } catch (e) {}
    return base;
  }

  function saveOnboardingState(ob) {
    try {
      localStorage.setItem(RK_ONBOARDING_KEY, JSON.stringify(ob));
    } catch (e) {}
  }

  function initOnboardingSession() {
    const ob = loadOnboardingState();
    const today = getTodayDateStamp();
    if (!ob.visitDays.includes(today)) {
      ob.visitDays.push(today);
      if (ob.visitDays.length > 60) ob.visitDays = ob.visitDays.slice(-60);
    }
    ob.sessionCount = (ob.sessionCount || 0) + 1;
    saveOnboardingState(ob);
    return ob;
  }

  function recordOnboardingActivity(type, uniqueKey = null) {
    const ob = loadOnboardingState();
    if (type === "verse") {
      if (uniqueKey) {
        if (sessionReadVerseKeys.has(uniqueKey)) return;
        sessionReadVerseKeys.add(uniqueKey);
      }
      ob.versesReadCount = (ob.versesReadCount || 0) + 1;
    } else if (type === "hadith") {
      if (uniqueKey !== null && uniqueKey !== undefined) {
        if (sessionReadHadithIds.has(uniqueKey)) return;
        sessionReadHadithIds.add(uniqueKey);
      }
      ob.hadithsReadCount = (ob.hadithsReadCount || 0) + 1;
    } else if (type === "save") {
      ob.hasSavedItem = true;
    } else if (type === "note") {
      ob.hasAddedNote = true;
    } else if (type === "share") {
      ob.hasSharedCard = true;
    }
    saveOnboardingState(ob);
  }

  function isOnboardingValueMet(ob) {
    return (
      (ob.versesReadCount || 0) >= 5 ||
      (ob.hadithsReadCount || 0) >= 5 ||
      !!ob.hasSavedItem ||
      !!ob.hasAddedNote ||
      !!ob.hasSharedCard ||
      (Array.isArray(ob.visitDays) && ob.visitDays.length >= 2)
    );
  }

  function canAutoShowOnboarding(ob, kind) {
    const count = kind === "install" ? (ob.installDismissCount || 0) : (ob.pushDismissCount || 0);
    const lastTs = kind === "install" ? (ob.installLastDismissedAt || 0) : (ob.pushLastDismissedAt || 0);
    if (count >= ONBOARDING_MAX_DISMISS) return false;
    if (lastTs && Date.now() - lastTs < ONBOARDING_COOLDOWN_MS) return false;
    return true;
  }

  function isAnyOverlayOrSettingsOpen() {
    return (
      currentView === "settings" ||
      (noteModal && !noteModal.classList.contains("hidden")) ||
      (shareModal && !shareModal.classList.contains("hidden")) ||
      (jumpModal && !jumpModal.classList.contains("hidden")) ||
      (installGuideModal && !installGuideModal.classList.contains("hidden")) ||
      (pushPromptModal && !pushPromptModal.classList.contains("hidden")) ||
      (mobileInstallPromptModal && !mobileInstallPromptModal.classList.contains("hidden"))
    );
  }

  function canOfferPushNotification(ob) {
    if (!pushPromptModal || !window.location.protocol.startsWith("http")) return false;
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) return false;
    if (isPushSubscribed || ob.pushGranted || Notification.permission === "granted" || Notification.permission === "denied") {
      return false;
    }
    return canAutoShowOnboarding(ob, "push");
  }

  function evaluateOnboardingPrompt(trigger = "home-return") {
    if (onboardingPromptShownThisSession) return false;
    if (isInAppBrowser()) return false;
    if (isAnyOverlayOrSettingsOpen()) return false;

    const ob = loadOnboardingState();
    const platform = getDevicePlatform();
    const standalone = isRunningStandalone();

    // 1. Standalone app mode (Android or iOS): show push pre-prompt on first standalone open (or value moment)
    if (standalone) {
      if (!canOfferPushNotification(ob)) return false;
      if (trigger === "standalone-open" && ob.standalonePushAsked && !isOnboardingValueMet(ob)) return false;
      ob.standalonePushAsked = true;
      saveOnboardingState(ob);
      onboardingPromptShownThisSession = true;
      openPushPromptModal();
      return true;
    }

    // Never open anything on first browser visit before value moment is met
    if (!isOnboardingValueMet(ob)) return false;

    // 2. iOS Safari (non-standalone): NEVER show push prompt; only show install bottom sheet
    if (platform === "ios") {
      if (!ob.installAccepted && canAutoShowOnboarding(ob, "install")) {
        return openInstallOnboardingSheet("ios");
      }
      return false;
    }

    // 3. Android (Chrome/Edge): First show install sheet; push only on a later session if install was dismissed
    if (platform === "android") {
      if (!ob.installAccepted && canAutoShowOnboarding(ob, "install")) {
        return openInstallOnboardingSheet("android");
      }
      if ((ob.installDismissCount || 0) > 0 && canOfferPushNotification(ob)) {
        onboardingPromptShownThisSession = true;
        openPushPromptModal();
        return true;
      }
      return false;
    }

    // 4. Desktop: Completely silent on 1st visit; on 2nd+ visit offer a single calm install or push sheet
    if (platform === "desktop") {
      const isReturnVisit = (ob.sessionCount || 1) >= 2 || (ob.visitDays && ob.visitDays.length >= 2);
      if (!isReturnVisit) return false;
      if (deferredInstallPrompt && !ob.installAccepted && canAutoShowOnboarding(ob, "install")) {
        return openInstallOnboardingSheet("desktop");
      }
      if (canOfferPushNotification(ob)) {
        onboardingPromptShownThisSession = true;
        openPushPromptModal();
        return true;
      }
      return false;
    }

    return false;
  }

  function openInstallOnboardingSheet(platform) {
    if (!mobileInstallPromptModal || isRunningAsInstalledApp()) return false;
    if (onboardingInstallTitle) {
      onboardingInstallTitle.textContent =
        platform === "desktop" ? "Bilgisayarına Uygulama Olarak Ekle" : "Ana Ekranına Ekle";
    }
    if (onboardingInstallDesc) {
      onboardingInstallDesc.textContent =
        "Okuduğun âyetlere ve notlarına tek dokunuşla, internetsiz ulaşmak ister misin?";
    }
    if (btnMobileInstallPromptAccept) {
      btnMobileInstallPromptAccept.textContent =
        platform === "ios" ? "Ana Ekrana Ekle" : "Uygulamayı Yükle";
    }
    onboardingPromptShownThisSession = true;
    const wasHidden = mobileInstallPromptModal.classList.contains("hidden");
    mobileInstallPromptModal.classList.remove("hidden");
    if (wasHidden) pushUiHistoryStep({ modal: "install-prompt" });
    activateModalFocus(mobileInstallPromptModal, btnMobileInstallPromptAccept);
    return true;
  }

  // ==================== USER DATA BACKUP & RESTORE (.JSON) ====================
  function buildUserBackupPayload() {
    return {
      app: "Rehber Kur'an",
      backupVersion: 1,
      appVersion: window.APP_BUILD_VERSION || "95",
      exportedAt: new Date().toISOString(),
      state: {
        theme: state.theme,
        fontSize: state.fontSize,
        fontFamily: state.fontFamily,
        readingMode: state.readingMode || "card",
        dailyGoal: [0, 5, 10, 20, 30].includes(state.dailyGoal) ? state.dailyGoal : 10,
        keepAwake: !!state.keepAwake,
        readSurahs: state.readSurahs || {},
        readJuzs: state.readJuzs || {},
        surahProgress: state.surahProgress || {},
        lastSurahId: state.lastSurahId || 1,
        lastHadisIndex: state.lastHadisIndex || 0,
        savedVerses: state.savedVerses || {},
        savedHadiths: state.savedHadiths || {},
        savedNotes: state.savedNotes || {},
        shareTheme: state.shareTheme || "emerald",
        shareFormat: state.shareFormat || "portrait",
        dailyStats: state.dailyStats || { date: "", readVerseKeys: [], historyDays: {} },
        zikirmatik: ensureZikirState(),
        todayReadDate: state.todayReadDate || "",
        todayReadVerses: Array.isArray(state.todayReadVerses) ? state.todayReadVerses : [],
        streakDays: state.streakDays || 0,
        lastActiveDate: state.lastActiveDate || ""
      },
      onboardingState: loadOnboardingState()
    };
  }

  function exportUserBackupJson() {
    try {
      const payload = buildUserBackupPayload();
      window.__lastBackupPayload = payload;
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `rehber-kuran-yedek-${getTodayDateStamp()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast("Yedek dosyanız indirildi");
    } catch (e) {
      showToast("Yedek dosyası oluşturulamadı");
    }
  }

  function isPlainObject(val) {
    return val !== null && typeof val === "object" && !Array.isArray(val);
  }

  async function importUserBackupFile(file) {
    try {
      const text = await file.text();
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (parseErr) {
        showToast("Geçersiz veya bozuk yedek dosyası (.json okunamadı)");
        return;
      }

      if (!isPlainObject(parsed) || !isPlainObject(parsed.state)) {
        showToast("Geçersiz yedek dosyası: Rehber Kur'an yedeği bulunamadı");
        return;
      }

      const st = parsed.state;
      const hasValidShape =
        isPlainObject(st.readSurahs) ||
        isPlainObject(st.savedVerses) ||
        isPlainObject(st.savedHadiths) ||
        isPlainObject(st.savedNotes) ||
        isPlainObject(st.surahProgress);

      if (!hasValidShape) {
        showToast("Yedek dosyası eksik veya bozuk görünüyor");
        return;
      }

      if (st.theme === "dark" || st.theme === "light" || st.theme === "sepia") state.theme = st.theme;
      if (typeof st.fontSize === "number" && st.fontSize >= 16 && st.fontSize <= 32) state.fontSize = st.fontSize;
      if (st.fontFamily && FONT_MAP[st.fontFamily]) state.fontFamily = st.fontFamily;
      if (st.readingMode === "card" || st.readingMode === "list") state.readingMode = st.readingMode;
      if ([0, 5, 10, 20, 30].includes(st.dailyGoal)) state.dailyGoal = st.dailyGoal;
      if (isPlainObject(st.dailyStats)) {
        state.dailyStats = {
          date: typeof st.dailyStats.date === "string" ? st.dailyStats.date : "",
          readVerseKeys: Array.isArray(st.dailyStats.readVerseKeys) ? st.dailyStats.readVerseKeys : [],
          historyDays: isPlainObject(st.dailyStats.historyDays) ? st.dailyStats.historyDays : {}
        };
      }
      if (typeof st.keepAwake === "boolean") state.keepAwake = st.keepAwake;
      if (isPlainObject(st.readSurahs)) state.readSurahs = st.readSurahs;
      if (isPlainObject(st.readJuzs)) state.readJuzs = st.readJuzs;
      if (isPlainObject(st.surahProgress)) state.surahProgress = st.surahProgress;
      if (typeof st.lastSurahId === "number" && st.lastSurahId >= 1 && st.lastSurahId <= 114) state.lastSurahId = Math.floor(st.lastSurahId);
      if (typeof st.lastHadisIndex === "number" && st.lastHadisIndex >= 0) state.lastHadisIndex = Math.floor(st.lastHadisIndex);
      if (isPlainObject(st.savedVerses)) state.savedVerses = st.savedVerses;
      if (isPlainObject(st.savedHadiths)) state.savedHadiths = st.savedHadiths;
      if (isPlainObject(st.savedNotes)) state.savedNotes = st.savedNotes;
      if (isPlainObject(st.zikirmatik)) state.zikirmatik = normalizeZikirState(st.zikirmatik);
      if (typeof st.shareTheme === "string") state.shareTheme = st.shareTheme;
      if (typeof st.shareFormat === "string") state.shareFormat = st.shareFormat;
      if (typeof st.todayReadDate === "string") state.todayReadDate = st.todayReadDate;
      if (Array.isArray(st.todayReadVerses)) state.todayReadVerses = st.todayReadVerses;
      if (typeof st.streakDays === "number" && st.streakDays >= 0) state.streakDays = Math.floor(st.streakDays);
      if (typeof st.lastActiveDate === "string") state.lastActiveDate = st.lastActiveDate;

      saveState();

      if (isPlainObject(parsed.onboardingState)) {
        const mergedOb = Object.assign(defaultOnboardingState(), parsed.onboardingState, {
          visitDays: Array.isArray(parsed.onboardingState.visitDays) ? parsed.onboardingState.visitDays : []
        });
        saveOnboardingState(mergedOb);
      }

      applyTheme(state.theme);
      applyFontSize(state.fontSize);
      applyFontFamily(state.fontFamily);
      applyKeepAwakeUI();
      applyDailyGoalUI();
      updateReadingModeButtonsUI();
      renderHomeStats();
      if (currentView === "saved-verses") renderSavedVerses();
      if (currentView === "surahs") renderSurahList(false);
      showToast("Yedeğiniz başarıyla yüklendi");
    } catch (e) {
      showToast("Yedek dosyası okunurken bir hata oluştu");
    }
  }

  // ==================== OPTIONAL GOOGLE SIGN-IN & DRIVE APPDATA CLOUD SYNC (v78) ====================
  const GOOGLE_CLIENT_ID = "620938241173-e78mgrvhbh0hsinoo026sdc0vr4ro9fu.apps.googleusercontent.com";
  const GOOGLE_OAUTH_SCOPES = "openid profile email https://www.googleapis.com/auth/drive.appdata";
  const GOOGLE_SYNC_FILENAME = "rehber-kuran-sync.json";
  const CLOUD_AUTH_STORAGE_KEY = "rk_google_cloud_auth_v1";
  const CLOUD_TOKEN_SESSION_KEY = "rk_google_cloud_token_v1";

  let googleTokenClient = null;
  let gsiLoadPromise = null;
  let cloudSyncDebounceTimer = null;
  let cloudSyncInFlight = false;

  function loadCloudAuthMeta() {
    try {
      const raw = localStorage.getItem(CLOUD_AUTH_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return isPlainObject(parsed) && parsed.email ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function saveCloudAuthMeta(meta) {
    try {
      if (!meta) {
        localStorage.removeItem(CLOUD_AUTH_STORAGE_KEY);
      } else {
        localStorage.setItem(CLOUD_AUTH_STORAGE_KEY, JSON.stringify(meta));
      }
    } catch (e) {}
  }

  function getCachedCloudToken() {
    try {
      const raw = sessionStorage.getItem(CLOUD_TOKEN_SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.accessToken && typeof parsed.expiresAt === "number" && Date.now() < parsed.expiresAt - 60000) {
        return parsed.accessToken;
      }
    } catch (e) {}
    return null;
  }

  function saveCachedCloudToken(accessToken, expiresInSec) {
    try {
      if (!accessToken) {
        sessionStorage.removeItem(CLOUD_TOKEN_SESSION_KEY);
        return;
      }
      const ttlMs = Math.max(300, Number(expiresInSec) || 3500) * 1000;
      sessionStorage.setItem(
        CLOUD_TOKEN_SESSION_KEY,
        JSON.stringify({ accessToken, expiresAt: Date.now() + ttlMs })
      );
    } catch (e) {}
  }

  function formatCloudSyncTime(ts) {
    if (!ts) return "Bulut yedeklemesi hazır";
    try {
      const d = new Date(ts);
      const hm = d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
      const todayKey = getLocalDateKey();
      const syncKey = getLocalDateKey(d);
      if (syncKey === todayKey) return `Son senkronizasyon: Bugün ${hm}`;
      const dm = d.toLocaleDateString("tr-TR", { day: "2-digit", month: "short" });
      return `Son senkronizasyon: ${dm} ${hm}`;
    } catch (e) {
      return "Bulut yedeklemesi güncel";
    }
  }

  function renderCloudAuthUI() {
    if (!cloudSignedOutBox || !cloudSignedInBox) return;
    const meta = loadCloudAuthMeta();
    if (!meta) {
      cloudSignedOutBox.classList.remove("hidden");
      cloudSignedInBox.classList.add("hidden");
      return;
    }
    cloudSignedOutBox.classList.add("hidden");
    cloudSignedInBox.classList.remove("hidden");
    if (cloudUserName) cloudUserName.textContent = meta.name || "Google Hesabı";
    if (cloudUserEmail) cloudUserEmail.textContent = meta.email || "";
    if (cloudUserAvatar) {
      cloudUserAvatar.src = meta.picture || "icon-192.png?v=39";
    }
    if (cloudLastSyncText) {
      cloudLastSyncText.textContent = cloudSyncInFlight
        ? "Senkronize ediliyor..."
        : formatCloudSyncTime(meta.lastSyncedAt);
    }
    if (btnCloudSyncNow) {
      btnCloudSyncNow.disabled = cloudSyncInFlight;
      btnCloudSyncNow.textContent = cloudSyncInFlight ? "Senkronize Ediliyor..." : "Şimdi Senkronize Et";
    }
  }

  function loadGoogleGsiScript() {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) {
      return Promise.resolve(true);
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return Promise.resolve(false);
    }
    if (gsiLoadPromise) return gsiLoadPromise;

    gsiLoadPromise = new Promise((resolve) => {
      const existing = document.querySelector('script[data-rk-gsi="1"]');
      if (existing) {
        existing.addEventListener("load", () => resolve(!!(window.google && window.google.accounts && window.google.accounts.oauth2)));
        existing.addEventListener("error", () => { gsiLoadPromise = null; resolve(false); });
        return;
      }
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.dataset.rkGsi = "1";
      const timeout = setTimeout(() => { gsiLoadPromise = null; resolve(false); }, 8000);
      script.onload = () => {
        clearTimeout(timeout);
        resolve(!!(window.google && window.google.accounts && window.google.accounts.oauth2));
      };
      script.onerror = () => {
        clearTimeout(timeout);
        gsiLoadPromise = null;
        resolve(false);
      };
      document.head.appendChild(script);
    });
    return gsiLoadPromise;
  }

  function buildCloudSyncSnapshot() {
    return {
      app: "Rehber Kur'an",
      syncVersion: 1,
      appVersion: window.APP_BUILD_VERSION || "95",
      updatedAt: state.updatedAt || Date.now(),
      state: {
        theme: state.theme,
        fontSize: state.fontSize,
        fontFamily: state.fontFamily,
        readingMode: state.readingMode || "card",
        dailyGoal: [0, 5, 10, 20, 30].includes(state.dailyGoal) ? state.dailyGoal : 10,
        keepAwake: !!state.keepAwake,
        shareTheme: state.shareTheme || "emerald",
        shareFormat: state.shareFormat || "portrait",
        readSurahs: state.readSurahs || {},
        readJuzs: state.readJuzs || {},
        surahProgress: state.surahProgress || {},
        lastActiveSurah: state.lastActiveSurah || null,
        lastHadisIndex: state.lastHadisIndex || 0,
        savedVerses: state.savedVerses || {},
        savedHadiths: state.savedHadiths || {},
        savedNotes: state.savedNotes || {},
        dailyStats: state.dailyStats || { date: "", readVerseKeys: [], historyDays: {} },
        zikirmatik: ensureZikirState(),
        updatedAt: state.updatedAt || Date.now()
      }
    };
  }

  // Pure, deterministic zero-data-loss merge between local and cloud states
  function mergeSyncStates(localRaw, remoteRaw) {
    const loc = isPlainObject(localRaw) ? localRaw : {};
    const rem = isPlainObject(remoteRaw) ? remoteRaw : {};
    const locTime = typeof loc.updatedAt === "number" ? loc.updatedAt : 0;
    const remTime = typeof rem.updatedAt === "number" ? rem.updatedAt : 0;
    const preferRemote = remTime > locTime;

    // 1. Read Surahs & Read Juzs: union preserving all read=true flags
    const mergedReadSurahs = {};
    const locRead = isPlainObject(loc.readSurahs) ? loc.readSurahs : {};
    const remRead = isPlainObject(rem.readSurahs) ? rem.readSurahs : {};
    Object.keys(Object.assign({}, remRead, locRead)).forEach((k) => {
      if (locRead[k] || remRead[k]) mergedReadSurahs[k] = true;
    });

    const mergedReadJuzs = {};
    const locJuz = isPlainObject(loc.readJuzs) ? loc.readJuzs : {};
    const remJuz = isPlainObject(rem.readJuzs) ? rem.readJuzs : {};
    Object.keys(Object.assign({}, remJuz, locJuz)).forEach((k) => {
      if (locJuz[k] || remJuz[k]) mergedReadJuzs[k] = true;
    });

    // 2. Surah Progress: union preserving non-zero / max progress per surah
    const mergedSurahProgress = {};
    const locProg = isPlainObject(loc.surahProgress) ? loc.surahProgress : {};
    const remProg = isPlainObject(rem.surahProgress) ? rem.surahProgress : {};
    Object.keys(Object.assign({}, remProg, locProg)).forEach((k) => {
      const lv = typeof locProg[k] === "number" ? locProg[k] : 0;
      const rv = typeof remProg[k] === "number" ? remProg[k] : 0;
      const best = Math.max(lv, rv);
      if (best > 0) mergedSurahProgress[k] = best;
    });

    // 3. Saved Verses & Hadiths: union, newer savedAt wins on collision
    const mergeTimestampedMap = (locMap, remMap, timeField) => {
      const out = {};
      const lObj = isPlainObject(locMap) ? locMap : {};
      const rObj = isPlainObject(remMap) ? remMap : {};
      Object.keys(Object.assign({}, rObj, lObj)).forEach((k) => {
        const lItem = lObj[k];
        const rItem = rObj[k];
        if (lItem && !rItem) out[k] = lItem;
        else if (rItem && !lItem) out[k] = rItem;
        else if (lItem && rItem) {
          const lt = typeof lItem[timeField] === "number" ? lItem[timeField] : locTime;
          const rt = typeof rItem[timeField] === "number" ? rItem[timeField] : remTime;
          out[k] = rt > lt ? rItem : lItem;
        }
      });
      return out;
    };

    const mergedSavedVerses = mergeTimestampedMap(loc.savedVerses, rem.savedVerses, "savedAt");
    const mergedSavedHadiths = mergeTimestampedMap(loc.savedHadiths, rem.savedHadiths, "savedAt");
    const mergedSavedNotes = mergeTimestampedMap(loc.savedNotes, rem.savedNotes, "updatedAt");

    // 4. Daily Stats: merge historyDays with max, union readVerseKeys for most recent date
    const locDaily = isPlainObject(loc.dailyStats) ? loc.dailyStats : { date: "", readVerseKeys: [], historyDays: {} };
    const remDaily = isPlainObject(rem.dailyStats) ? rem.dailyStats : { date: "", readVerseKeys: [], historyDays: {} };
    const mergedHistoryDays = {};
    const lHist = isPlainObject(locDaily.historyDays) ? locDaily.historyDays : {};
    const rHist = isPlainObject(remDaily.historyDays) ? remDaily.historyDays : {};
    Object.keys(Object.assign({}, rHist, lHist)).forEach((d) => {
      mergedHistoryDays[d] = Math.max(Number(lHist[d]) || 0, Number(rHist[d]) || 0);
    });
    const activeDate = (remDaily.date || "") > (locDaily.date || "") ? remDaily.date : (locDaily.date || "");
    const keySet = new Set();
    if (locDaily.date === activeDate && Array.isArray(locDaily.readVerseKeys)) {
      locDaily.readVerseKeys.forEach((k) => keySet.add(k));
    }
    if (remDaily.date === activeDate && Array.isArray(remDaily.readVerseKeys)) {
      remDaily.readVerseKeys.forEach((k) => keySet.add(k));
    }
    const mergedReadVerseKeys = Array.from(keySet);
    if (activeDate && mergedReadVerseKeys.length > 0) {
      mergedHistoryDays[activeDate] = Math.max(mergedHistoryDays[activeDate] || 0, mergedReadVerseKeys.length);
    }

    // 5. Zikirmatik: per-dhikr newer updatedAt wins, union customDhikrs, max lifetime/rounds
    const locZikir = normalizeZikirState(loc.zikirmatik);
    const remZikir = normalizeZikirState(rem.zikirmatik);
    const mergedZikirItems = {};
    Object.keys(Object.assign({}, remZikir.items, locZikir.items)).forEach((id) => {
      const lItem = locZikir.items[id];
      const rItem = remZikir.items[id];
      if (lItem && !rItem) mergedZikirItems[id] = lItem;
      else if (rItem && !lItem) mergedZikirItems[id] = rItem;
      else if (lItem && rItem) {
        const base = rItem.updatedAt > lItem.updatedAt ? rItem : lItem.updatedAt > rItem.updatedAt ? lItem : (rItem.count > lItem.count ? rItem : lItem);
        mergedZikirItems[id] = Object.assign({}, base, {
          rounds: Math.max(lItem.rounds || 0, rItem.rounds || 0),
          totalCount: Math.max(lItem.totalCount || 0, rItem.totalCount || 0)
        });
      }
    });
    const customMap = new Map();
    [...remZikir.customDhikrs, ...locZikir.customDhikrs].forEach((c) => {
      if (c && c.id) customMap.set(c.id, c);
    });
    const preferRemoteZikir = remZikir.updatedAt > locZikir.updatedAt;
    const mergedTodayDate = (remZikir.todayDate || "") > (locZikir.todayDate || "") ? remZikir.todayDate : (locZikir.todayDate || "");
    const mergedTodayTotal = mergedTodayDate
      ? Math.max(
          locZikir.todayDate === mergedTodayDate ? locZikir.todayTotal : 0,
          remZikir.todayDate === mergedTodayDate ? remZikir.todayTotal : 0
        )
      : 0;
    const mergedZikirmatik = {
      mode: preferRemoteZikir ? remZikir.mode : locZikir.mode,
      selectedId: preferRemoteZikir ? remZikir.selectedId : locZikir.selectedId,
      vibrate: preferRemoteZikir ? remZikir.vibrate : locZikir.vibrate,
      sound: preferRemoteZikir ? remZikir.sound : locZikir.sound,
      lifetimeTotal: Math.max(locZikir.lifetimeTotal || 0, remZikir.lifetimeTotal || 0),
      todayDate: mergedTodayDate,
      todayTotal: mergedTodayTotal,
      completedRounds: Math.max(locZikir.completedRounds || 0, remZikir.completedRounds || 0),
      customDhikrs: Array.from(customMap.values()),
      tesbihat: preferRemoteZikir ? remZikir.tesbihat : locZikir.tesbihat,
      items: mergedZikirItems,
      updatedAt: Math.max(locZikir.updatedAt, remZikir.updatedAt)
    };

    const pick = (field, fallback) => {
      if (preferRemote && rem[field] !== undefined) return rem[field];
      if (loc[field] !== undefined) return loc[field];
      if (rem[field] !== undefined) return rem[field];
      return fallback;
    };

    return {
      theme: pick("theme", "dark"),
      fontSize: pick("fontSize", 22),
      fontFamily: pick("fontFamily", "nunito"),
      readingMode: pick("readingMode", "card"),
      dailyGoal: pick("dailyGoal", 10),
      keepAwake: !!pick("keepAwake", false),
      shareTheme: pick("shareTheme", "emerald"),
      shareFormat: pick("shareFormat", "portrait"),
      readSurahs: mergedReadSurahs,
      readJuzs: mergedReadJuzs,
      surahProgress: mergedSurahProgress,
      lastActiveSurah: pick("lastActiveSurah", null),
      lastHadisIndex: Math.max(Number(loc.lastHadisIndex) || 0, Number(rem.lastHadisIndex) || 0),
      savedVerses: mergedSavedVerses,
      savedHadiths: mergedSavedHadiths,
      savedNotes: mergedSavedNotes,
      dailyStats: {
        date: activeDate,
        readVerseKeys: mergedReadVerseKeys,
        historyDays: mergedHistoryDays
      },
      zikirmatik: mergedZikirmatik,
      updatedAt: Math.max(locTime, remTime, Date.now())
    };
  }

  window.__mergeSyncStates = mergeSyncStates;

  function applyMergedStateToApp(merged) {
    if (!isPlainObject(merged)) return;
    if (merged.theme === "dark" || merged.theme === "light" || merged.theme === "sepia") state.theme = merged.theme;
    if (typeof merged.fontSize === "number" && merged.fontSize >= 16 && merged.fontSize <= 32) state.fontSize = merged.fontSize;
    if (merged.fontFamily && FONT_MAP[merged.fontFamily]) state.fontFamily = merged.fontFamily;
    if (merged.readingMode === "card" || merged.readingMode === "list") state.readingMode = merged.readingMode;
    if ([0, 5, 10, 20, 30].includes(merged.dailyGoal)) state.dailyGoal = merged.dailyGoal;
    if (typeof merged.keepAwake === "boolean") state.keepAwake = merged.keepAwake;
    if (merged.shareTheme === "emerald" || merged.shareTheme === "parchment" || merged.shareTheme === "night") {
      state.shareTheme = merged.shareTheme;
    }
    if (merged.shareFormat === "square" || merged.shareFormat === "portrait" || merged.shareFormat === "story") {
      state.shareFormat = merged.shareFormat;
    }
    if (isPlainObject(merged.readSurahs)) state.readSurahs = merged.readSurahs;
    if (isPlainObject(merged.readJuzs)) state.readJuzs = merged.readJuzs;
    if (isPlainObject(merged.surahProgress)) state.surahProgress = merged.surahProgress;
    if (merged.lastActiveSurah) state.lastActiveSurah = merged.lastActiveSurah;
    if (typeof merged.lastHadisIndex === "number" && merged.lastHadisIndex >= 0) state.lastHadisIndex = Math.floor(merged.lastHadisIndex);
    if (isPlainObject(merged.savedVerses)) state.savedVerses = merged.savedVerses;
    if (isPlainObject(merged.savedHadiths)) state.savedHadiths = merged.savedHadiths;
    if (isPlainObject(merged.savedNotes)) state.savedNotes = merged.savedNotes;
    if (isPlainObject(merged.dailyStats)) state.dailyStats = merged.dailyStats;
    if (isPlainObject(merged.zikirmatik)) state.zikirmatik = normalizeZikirState(merged.zikirmatik);
    state.updatedAt = typeof merged.updatedAt === "number" ? merged.updatedAt : Date.now();

    saveState({ skipCloudSync: true, preserveUpdatedAt: true });
    applyTheme(state.theme);
    applyFontSize(state.fontSize);
    applyFontFamily(state.fontFamily);
    applyKeepAwakeUI();
    applyDailyGoalUI();
    updateReadingModeButtonsUI();
    renderHomeStats();
    if (currentView === "saved-verses") renderSavedVerses();
    if (currentView === "surahs") renderSurahList(false);
    if (currentView === "zikirmatik") renderZikirmatikView();
    if (currentView === "achievements") renderAchievementsView();
    if (currentView === "settings") updateSettingsAchievementsSummary();
  }

  async function fetchGoogleUserProfile(accessToken) {
    const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!res.ok) throw new Error("Profil alınamadı");
    return res.json();
  }

  async function findDriveSyncFileId(accessToken) {
    const query = encodeURIComponent(`name='${GOOGLE_SYNC_FILENAME}' and trashed=false`);
    const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${query}&fields=files(id,name,modifiedTime)&pageSize=1`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!res.ok) throw new Error("Drive arama hatası");
    const data = await res.json();
    return data && Array.isArray(data.files) && data.files.length > 0 ? data.files[0].id : null;
  }

  async function downloadDriveSyncFile(accessToken, fileId) {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!res.ok) throw new Error("Drive indirme hatası");
    return res.json();
  }

  async function uploadDriveSyncFile(accessToken, snapshotObj, existingFileId) {
    const jsonBody = JSON.stringify(snapshotObj);
    if (existingFileId) {
      const res = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=media`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json; charset=UTF-8"
          },
          body: jsonBody
        }
      );
      if (res.ok) {
        const data = await res.json();
        return data.id || existingFileId;
      }
      if (res.status !== 404) throw new Error("Drive güncelleme hatası");
    }

    const boundary = "rk_sync_boundary_" + Date.now();
    const metadata = JSON.stringify({
      name: GOOGLE_SYNC_FILENAME,
      parents: ["appDataFolder"],
      mimeType: "application/json"
    });
    const multipartBody =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${metadata}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${jsonBody}\r\n` +
      `--${boundary}--`;

    const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`
      },
      body: multipartBody
    });
    if (!res.ok) throw new Error("Drive yükleme hatası");
    const created = await res.json();
    return created.id || null;
  }

  async function requestGoogleAccessToken(promptMode = "select_account") {
    const loaded = await loadGoogleGsiScript();
    if (!loaded || !window.google || !window.google.accounts || !window.google.accounts.oauth2) {
      throw new Error("GSI_UNAVAILABLE");
    }
    return new Promise((resolve, reject) => {
      try {
        googleTokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: GOOGLE_CLIENT_ID,
          scope: GOOGLE_OAUTH_SCOPES,
          callback: (tokenResp) => {
            if (!tokenResp || tokenResp.error || !tokenResp.access_token) {
              reject(new Error((tokenResp && tokenResp.error) || "AUTH_CANCELLED"));
              return;
            }
            saveCachedCloudToken(tokenResp.access_token, tokenResp.expires_in);
            resolve(tokenResp.access_token);
          },
          error_callback: (err) => {
            reject(new Error((err && err.type) || "AUTH_POPUP_CLOSED"));
          }
        });
        googleTokenClient.requestAccessToken({ prompt: promptMode });
      } catch (e) {
        reject(e);
      }
    });
  }

  async function performFullCloudSync({ interactive = false, silent = false } = {}) {
    if (cloudSyncInFlight) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      if (!silent) showToast("İnternet bağlantısı yok — yerel verilerle devam edebilirsiniz");
      return;
    }

    cloudSyncInFlight = true;
    renderCloudAuthUI();

    try {
      let token = getCachedCloudToken();
      if (!token) {
        token = await requestGoogleAccessToken(interactive ? "select_account" : "");
      }

      let meta = loadCloudAuthMeta() || {};
      if (!meta.email || interactive) {
        try {
          const profile = await fetchGoogleUserProfile(token);
          meta = Object.assign(meta, {
            email: profile.email || meta.email || "",
            name: profile.name || meta.name || "Google Hesabı",
            picture: profile.picture || meta.picture || ""
          });
        } catch (profileErr) {}
      }

      let fileId = meta.driveFileId || null;
      if (!fileId) {
        fileId = await findDriveSyncFileId(token);
      }

      if (fileId) {
        try {
          const remoteData = await downloadDriveSyncFile(token, fileId);
          const remoteState = isPlainObject(remoteData) && isPlainObject(remoteData.state) ? remoteData.state : remoteData;
          if (isPlainObject(remoteState)) {
            const merged = mergeSyncStates(state, remoteState);
            applyMergedStateToApp(merged);
          }
        } catch (dlErr) {
          fileId = await findDriveSyncFileId(token);
        }
      }

      const snapshot = buildCloudSyncSnapshot();
      const savedFileId = await uploadDriveSyncFile(token, snapshot, fileId);
      meta.driveFileId = savedFileId || fileId;
      meta.lastSyncedAt = Date.now();
      saveCloudAuthMeta(meta);

      if (!silent) {
        showToast("Google Drive ile senkronize edildi");
      }
    } catch (err) {
      if (!silent) {
        if (err && err.message === "GSI_UNAVAILABLE") {
          showToast("Google girişi şu an yüklenemedi; çevrimdışı devam edebilirsiniz");
        } else if (err && (err.message === "AUTH_CANCELLED" || err.message === "AUTH_POPUP_CLOSED" || err.message === "popup_closed")) {
          showToast("Giriş işlemi iptal edildi");
        } else {
          showToast("Bulut senkronizasyonu tamamlanamadı");
        }
      }
    } finally {
      cloudSyncInFlight = false;
      renderCloudAuthUI();
    }
  }

  function scheduleCloudSync() {
    const meta = loadCloudAuthMeta();
    const token = getCachedCloudToken();
    if (!meta || !token) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;

    if (cloudSyncDebounceTimer) clearTimeout(cloudSyncDebounceTimer);
    cloudSyncDebounceTimer = setTimeout(() => {
      cloudSyncDebounceTimer = null;
      const liveMeta = loadCloudAuthMeta();
      const liveToken = getCachedCloudToken();
      if (!liveMeta || !liveToken || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
      performFullCloudSync({ interactive: false, silent: true }).catch(() => {});
    }, 3000);
  }

  function signOutGoogleCloud() {
    if (cloudSyncDebounceTimer) {
      clearTimeout(cloudSyncDebounceTimer);
      cloudSyncDebounceTimer = null;
    }
    const token = getCachedCloudToken();
    saveCachedCloudToken(null);
    saveCloudAuthMeta(null);
    try {
      if (token && window.google && window.google.accounts && window.google.accounts.oauth2) {
        window.google.accounts.oauth2.revoke(token, () => {});
      }
    } catch (e) {}
    renderCloudAuthUI();
    showToast("Google hesabından çıkış yapıldı. Cihazdaki verileriniz korundu.");
  }

  function initCloudSyncSupport() {
    renderCloudAuthUI();
    if (btnGoogleSignin) {
      btnGoogleSignin.addEventListener("click", () => {
        performFullCloudSync({ interactive: true, silent: false });
      });
    }
    if (btnCloudSyncNow) {
      btnCloudSyncNow.addEventListener("click", () => {
        performFullCloudSync({ interactive: false, silent: false });
      });
    }
    if (btnGoogleSignout) {
      btnGoogleSignout.addEventListener("click", () => {
        signOutGoogleCloud();
      });
    }
  }

  function initPwaSupport() {
    initOnboardingSession();
    const platform = getDevicePlatform();
    const standalone = isRunningStandalone();
    const inApp = isInAppBrowser();

    if (pwaInstallSection) {
      if (standalone) {
        pwaInstallSection.classList.add("hidden");
      } else if (inApp) {
        pwaInstallSection.classList.remove("hidden");
        if (btnHomeInstallSingle) btnHomeInstallSingle.classList.add("hidden");
        if (webviewInfoBar) webviewInfoBar.classList.remove("hidden");
      } else {
        pwaInstallSection.classList.remove("hidden");
        if (webviewInfoBar) webviewInfoBar.classList.add("hidden");
        if (btnHomeInstallSingle) {
          btnHomeInstallSingle.classList.remove("hidden");
          btnHomeInstallSingle.addEventListener("click", () => {
            const curPlatform = getDevicePlatform();
            if (curPlatform === "ios") {
              openInstallModal("ios");
            } else {
              triggerNativeInstall();
            }
          });
        }
        if (platform === "desktop") {
          if (installCardTitle) installCardTitle.textContent = "Bilgisayarına Uygulama Olarak Ekle";
          if (installCardDesc) installCardDesc.textContent = "İnternetsiz okuma • Bağımsız pencere • Tek tıkla aç";
        } else if (platform === "ios") {
          if (installCardTitle) installCardTitle.textContent = "Telefonuna Uygulama Olarak Ekle";
          if (installCardDesc) installCardDesc.textContent = "Safari ile 3 adımda Ana Ekrana Ekle";
        } else {
          if (installCardTitle) installCardTitle.textContent = "Telefonuna Uygulama Olarak Ekle";
          if (installCardDesc) installCardDesc.textContent = "İnternetsiz okuma • Tek dokunuşla aç";
        }
      }
    }

    if (btnCloseMobileInstallPrompt) {
      btnCloseMobileInstallPrompt.addEventListener("click", () => dismissMobileInstallPrompt());
    }
    if (btnMobileInstallPromptLater) {
      btnMobileInstallPromptLater.addEventListener("click", () => dismissMobileInstallPrompt());
    }
    if (mobileInstallPromptModal) {
      mobileInstallPromptModal.addEventListener("click", (e) => {
        if (e.target === mobileInstallPromptModal) dismissMobileInstallPrompt();
      });
    }
    if (btnMobileInstallPromptAccept) {
      btnMobileInstallPromptAccept.addEventListener("click", async () => {
        const curPlatform = getDevicePlatform();
        if ((curPlatform === "android" || curPlatform === "desktop") && deferredInstallPrompt) {
          closeMobileInstallPrompt({ fromPopState: true });
          const promptEvt = deferredInstallPrompt;
          deferredInstallPrompt = null;
          try {
            promptEvt.prompt();
            const choice = await promptEvt.userChoice;
            if (choice && choice.outcome === "accepted") {
              const ob = loadOnboardingState();
              ob.installAccepted = true;
              saveOnboardingState(ob);
            } else {
              const ob = loadOnboardingState();
              ob.installDismissCount = (ob.installDismissCount || 0) + 1;
              ob.installLastDismissedAt = Date.now();
              saveOnboardingState(ob);
            }
          } catch (e) {}
          return;
        }
        closeMobileInstallPrompt({ fromPopState: true });
        openInstallModal(curPlatform === "ios" ? "ios" : curPlatform === "desktop" ? "desktop" : "android", {
          reuseHistorySlot: true
        });
      });
    }

    // Capture Android/Desktop Chromium native install prompt
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      if (isRunningAsInstalledApp()) return;
      deferredInstallPrompt = e;
      if (installNativeWrap) installNativeWrap.classList.remove("hidden");
      if (installDesktopNativeWrap) installDesktopNativeWrap.classList.remove("hidden");
    });

    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      const ob = loadOnboardingState();
      ob.installAccepted = true;
      saveOnboardingState(ob);
      if (pwaInstallSection) pwaInstallSection.classList.add("hidden");
      closeInstallModal();
      closeMobileInstallPrompt({ fromPopState: true });
      showToast("Rehber Kur'an ana ekranınıza eklendi!");
    });

    // Register offline Service Worker on http/https (ZERO auto popups on browser first visit!)
    if (
      window.location.protocol.startsWith("http") &&
      "serviceWorker" in navigator
    ) {
      window.addEventListener("load", () => {
        navigator.serviceWorker
          .register("./sw.js?v=" + (window.APP_BUILD_VERSION || "95"))
          .then((reg) => {
            try {
              reg.update();
            } catch (e) {}
            syncDailyPushState().then(() => {
              // Only offer push pre-prompt automatically when opened as installed standalone app
              if (isRunningStandalone()) {
                setTimeout(() => evaluateOnboardingPrompt("standalone-open"), 1100);
              }
            });
          })
          .catch(() => {});
      });
    }
  }

  // ==================== DAILY WEB PUSH NOTIFICATIONS ====================
  function getTodayDateStamp() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function openPushPromptModal() {
    if (!pushPromptModal || !pushPromptModal.classList.contains("hidden")) return;
    pushPromptModal.classList.remove("hidden");
    pushUiHistoryStep();
    activateModalFocus(pushPromptModal, btnPushPromptAccept);
  }

  function closePushPromptModal(options = {}) {
    if (!pushPromptModal) return;
    const wasOpen = !pushPromptModal.classList.contains("hidden");
    pushPromptModal.classList.add("hidden");
    if (wasOpen) releaseModalFocus(pushPromptModal);
    if (wasOpen && !options.fromPopState) popUiHistoryStep();
  }

  function dismissPushPromptForToday(options = {}) {
    const ob = loadOnboardingState();
    ob.pushDismissCount = (ob.pushDismissCount || 0) + 1;
    ob.pushLastDismissedAt = Date.now();
    saveOnboardingState(ob);
    closePushPromptModal(options);
  }

  function closeMobileInstallPrompt(options = {}) {
    if (!mobileInstallPromptModal) return;
    const wasOpen = !mobileInstallPromptModal.classList.contains("hidden");
    mobileInstallPromptModal.classList.add("hidden");
    if (wasOpen) releaseModalFocus(mobileInstallPromptModal);
    if (wasOpen && !options.fromPopState) popUiHistoryStep();
  }

  function dismissMobileInstallPrompt(options = {}) {
    const ob = loadOnboardingState();
    ob.installDismissCount = (ob.installDismissCount || 0) + 1;
    ob.installLastDismissedAt = Date.now();
    saveOnboardingState(ob);
    closeMobileInstallPrompt(options);
  }
  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = window.atob(base64);
    const out = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) {
      out[i] = rawData.charCodeAt(i);
    }
    return out;
  }

  function isIosDevice() {
    const ua = navigator.userAgent || "";
    return /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function updateDailyPushUI(subscribed, customDesc) {
    isPushSubscribed = !!subscribed;
    if (btnToggleDailyPush) {
      btnToggleDailyPush.classList.toggle("is-on", isPushSubscribed);
      btnToggleDailyPush.setAttribute("aria-checked", isPushSubscribed ? "true" : "false");
    }
    if (dailyPushDesc) {
      if (customDesc) {
        dailyPushDesc.textContent = customDesc;
      } else if (isPushSubscribed) {
        dailyPushDesc.textContent = "Aktif • Günlük âyet (09:00 / 21:00) ve dinî günler";
      } else {
        dailyPushDesc.textContent = "Sabah 09:00, akşam 21:00 ve dinî günler";
      }
    }
    const calPushBtn = document.getElementById("btn-toggle-cal-push");
    const calNotifDesc = document.getElementById("cal-notif-desc");
    if (calPushBtn) {
      calPushBtn.classList.toggle("is-on", isPushSubscribed);
      calPushBtn.setAttribute("aria-checked", isPushSubscribed ? "true" : "false");
    }
    if (calNotifDesc) {
      if (customDesc) {
        calNotifDesc.textContent = customDesc;
      } else if (isPushSubscribed) {
        calNotifDesc.textContent = "Aktif • Kandil, Ramazan ve bayramlarda 1 gün önce akşam ve aynı gün sabah bildirim alırsınız";
      } else {
        calNotifDesc.textContent = "Kandil, Ramazan ve bayramlarda 1 gün önce akşam ve aynı gün sabah bildirim alın";
      }
    }
    if (pushInviteBanner) {
      let dismissed = false;
      try {
        dismissed = localStorage.getItem(PUSH_BANNER_DISMISSED_KEY) === "1";
      } catch (e) {}
      const canShowBanner =
        isRunningStandalone() &&
        !isPushSubscribed &&
        !dismissed &&
        "Notification" in window &&
        Notification.permission === "default" &&
        "PushManager" in window;
      pushInviteBanner.classList.toggle("hidden", !canShowBanner);
    }
  }

  async function syncDailyPushState() {
    if (!window.location.protocol.startsWith("http") || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      if (isIosDevice() && !isRunningStandalone()) {
        updateDailyPushUI(false, "iPhone’da önce Ana Ekrana Ekleyin");
      }
      return;
    }
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      updateDailyPushUI(!!sub);
    } catch (e) {}
  }

  async function enableDailyPushNotifications() {
    if (isPushBusy) return;
    if (!window.location.protocol.startsWith("http")) {
      showToast("Bildirimler yalnızca canlı sitede çalışır");
      return;
    }
    if (isIosDevice() && !isRunningStandalone()) {
      showToast("iPhone’da bildirim için önce Ana Ekrana Ekleyin");
      openInstallModal("ios");
      return false;
    }
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      showToast("Bu tarayıcı bildirimleri desteklemiyor");
      return;
    }

    isPushBusy = true;
    try {
      const permission =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();
      if (permission !== "granted") {
        markPushPromptDismissedToday();
        if (permission === "denied") {
          updateDailyPushUI(false, "Tarayıcı ayarlarından bildirim izni verin");
          showToast("Bildirim izni tarayıcıda engelli — adres çubuğundan açabilirsiniz");
        } else {
          updateDailyPushUI(false);
          showToast("Bildirim izni verilmedi");
        }
        return false;
      }

      let vapidPublicKey = FALLBACK_VAPID_PUBLIC_KEY;
      try {
        const cfgRes = await fetch("/api/push/config", { cache: "no-store" });
        if (cfgRes.ok) {
          const cfg = await cfgRes.json();
          if (cfg && cfg.vapidPublicKey) vapidPublicKey = cfg.vapidPublicKey;
        }
      } catch (e) {}

      let reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        reg = await navigator.serviceWorker.register("./sw.js?v=" + (window.APP_BUILD_VERSION || "95"));
      }
      reg = await navigator.serviceWorker.ready;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
        });
      }

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON() })
      });

      if (!res.ok) throw new Error("Subscribe HTTP " + res.status);
      updateDailyPushUI(true);
      showToast("Günlük 09:00 & 21:00 bildirimleri açıldı!");
      return true;
    } catch (e) {
      console.error("Push subscribe error:", e);
      updateDailyPushUI(false);
      showToast("Bildirim aboneliği açılamadı, lütfen tekrar deneyin");
      return false;
    } finally {
      isPushBusy = false;
    }
  }

  async function disableDailyPushNotifications() {
    if (isPushBusy) return;
    isPushBusy = true;
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          const endpoint = sub.endpoint;
          await sub.unsubscribe();
          fetch("/api/push/unsubscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint })
          }).catch(() => {});
        }
      }
      updateDailyPushUI(false);
      showToast("Günlük bildirimler kapatıldı");
    } catch (e) {
      showToast("Bildirim kapatılırken hata oluştu");
    } finally {
      isPushBusy = false;
    }
  }

  function handleDeepLinkQuery() {
    try {
      const params = new URLSearchParams(window.location.search);
      const viewParam = (params.get("view") || "").trim().toLowerCase();
      if (viewParam) {
        const viewMap = {
          surahs: "surahs",
          hadis: "hadis",
          saved: "saved-verses",
          "saved-verses": "saved-verses",
          topics: "topics",
          zikirmatik: "zikirmatik",
          calendar: "calendar",
          achievements: "achievements",
          search: "search",
          settings: "settings"
        };
        const mappedView = viewMap[viewParam];
        if (mappedView) {
          const cleanViewUrl = new URL(window.location.href);
          cleanViewUrl.searchParams.delete("view");
          window.history.replaceState({ rkSeq: 0 }, "", cleanViewUrl.pathname + cleanViewUrl.search + cleanViewUrl.hash);
          navigateTo(mappedView);
          return;
        }
      }

      const surahParam = Number(params.get("surah"));
      const verseParam = params.get("verse");
      if (!surahParam || !Array.isArray(SURAHS) || SURAHS.length === 0) return;

      const targetSurah = SURAHS.find((s) => s.id === surahParam);
      if (!targetSurah) return;

      let vIdx = 0;
      if (verseParam) {
        const cleanV = String(verseParam).trim();
        const foundIdx = targetSurah.verses.findIndex(
          (v) => String(v.verseNumber).trim() === cleanV || String(v.verseNumber).split(/[,-]/).map((x) => x.trim()).includes(cleanV)
        );
        if (foundIdx >= 0) vIdx = foundIdx;
      }

      // Clean URL params so refresh does not re-jump
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete("surah");
      cleanUrl.searchParams.delete("verse");
      window.history.replaceState({ rkSeq: 0 }, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);

      openSurahReader(targetSurah.id, vIdx);
    } catch (e) {}
  }

  // ==================== TURKCE HADIS READER VIEW ====================
  function getHadisCornerSVG(posClass) {
    return `
      <svg class="hadis-corner ${posClass}" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 4 H28 C18 6 12 12 10 22 C8 14 6 8 4 4 Z" fill="currentColor" fill-opacity="0.14"/>
        <path d="M4 4 H36 M4 4 V36" />
        <path d="M10 10 C18 10 22 14 22 22 C14 22 10 18 10 10 Z" />
        <circle cx="15" cy="15" r="2.2" fill="currentColor" />
      </svg>
    `;
  }

  function formatHadisShareText(h) {
    return `${h.title} (${h.mainTopic} • ${h.subTopic})\n\n${h.fullText}\n${h.source}\n— Rehber Kur'an`;
  }

  async function copyPlainText(text, successMsg) {
    let copied = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (e) {}
    }
    if (!copied) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch (e) {}
    }
    showToast(copied ? successMsg : "Kopyalama başarısız oldu");
  }

  let hadisRenderedCount = 0;
  const HADIS_BATCH_SIZE = 25;

  function parseHadisSourceEntries(rawSource) {
    const cleaned = String(rawSource || "").trim().replace(/^\((.*)\)$/, "$1").trim();
    if (!cleaned) return [];
    return cleaned.split(/\s*;\s*/).filter(Boolean).map((part) => {
      let text = part.trim();
      let hadisNo = "";
      const codeMatch = text.match(/^([A-ZÇĞİÖŞÜ]{1,3}\d+)\s+(.+)$/);
      if (codeMatch) {
        hadisNo = codeMatch[1];
        text = codeMatch[2].trim();
      }
      const commaParts = text.split(",").map((p) => p.trim()).filter(Boolean);
      const book = commaParts[0] || text;
      const section = commaParts.slice(1).join(", ");
      return { book, section, hadisNo };
    });
  }

  function renderHadisMetaPanel(container, h) {
    if (!container) return;
    container.innerHTML = "";
    const list = document.createElement("dl");
    list.className = "hadis-meta-list";

    const addRow = (label, value, extraClass = "") => {
      const row = document.createElement("div");
      row.className = "hadis-meta-row" + (extraClass ? " " + extraClass : "");
      const dt = document.createElement("dt");
      dt.className = "hadis-meta-label";
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.className = "hadis-meta-value";
      if (typeof value === "string") {
        dd.textContent = value;
      } else {
        dd.appendChild(value);
      }
      row.appendChild(dt);
      row.appendChild(dd);
      list.appendChild(row);
    };

    if (h.narrator && h.narrator.trim()) {
      addRow("Râvî", h.narrator.trim(), "hadis-meta-narrator");
    }

    const entries = parseHadisSourceEntries(h.source);
    if (entries.length === 0) {
      addRow("Kaynak", "Kaynak bilgisi belirtilmemiş", "hadis-meta-empty");
    } else if (entries.length === 1) {
      const e = entries[0];
      addRow("Kaynak Kitap", e.book, "hadis-meta-book");
      if (e.section) addRow("Kitap / Bölüm", e.section);
      if (e.hadisNo) addRow("Hadis No", e.hadisNo, "hadis-meta-num");
    } else {
      const booksWrap = document.createElement("div");
      booksWrap.className = "hadis-meta-multi";
      entries.forEach((e) => {
        const item = document.createElement("span");
        item.className = "hadis-meta-ref-chip";
        const parts = [e.book];
        if (e.section) parts.push(e.section);
        if (e.hadisNo) parts.push(`No: ${e.hadisNo}`);
        item.textContent = parts.join(" • ");
        booksWrap.appendChild(item);
      });
      addRow("Kaynaklar", booksWrap, "hadis-meta-book");
    }

    if (h.diyanetVolume && h.diyanetPage) {
      addRow("Hadislerle İslâm", `Cilt ${h.diyanetVolume}, Sayfa ${h.diyanetPage}`);
    }

    const uniqueBooks = [];
    entries.forEach((e) => {
      if (e.book && !uniqueBooks.includes(e.book)) uniqueBooks.push(e.book);
    });
    let summaryText = "Kaynak Bilgisi";
    if (uniqueBooks.length === 1) {
      summaryText = `Kaynak: ${uniqueBooks[0]}`;
    } else if (uniqueBooks.length === 2) {
      summaryText = `Kaynak: ${uniqueBooks[0]}, ${uniqueBooks[1]}`;
    } else if (uniqueBooks.length > 2) {
      summaryText = `Kaynak: ${uniqueBooks[0]}, ${uniqueBooks[1]} +${uniqueBooks.length - 2}`;
    }

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "hadis-meta-toggle";
    toggleBtn.setAttribute("aria-expanded", "false");

    const textSpan = document.createElement("span");
    textSpan.className = "hadis-meta-toggle-text";
    textSpan.textContent = summaryText;

    const chevronSpan = document.createElement("span");
    chevronSpan.className = "hadis-meta-chevron";
    chevronSpan.setAttribute("aria-hidden", "true");
    chevronSpan.textContent = "▾";

    toggleBtn.appendChild(textSpan);
    toggleBtn.appendChild(chevronSpan);

    const bodyWrap = document.createElement("div");
    bodyWrap.className = "hadis-meta-body hidden";
    bodyWrap.appendChild(list);

    container.classList.remove("is-open");
    toggleBtn.addEventListener("click", () => {
      const willOpen = bodyWrap.classList.contains("hidden");
      bodyWrap.classList.toggle("hidden", !willOpen);
      container.classList.toggle("is-open", willOpen);
      toggleBtn.setAttribute("aria-expanded", willOpen ? "true" : "false");
      chevronSpan.textContent = willOpen ? "▴" : "▾";
    });

    container.appendChild(toggleBtn);
    container.appendChild(bodyWrap);
  }

  function createHadisSlideElement(h, idx, total) {
    const slide = document.createElement("div");
    slide.className = "hadis-slide";

    const card = document.createElement("article");
    card.className = "hadis-card";
    card.innerHTML = `
        ${getHadisCornerSVG("tl")}
        ${getHadisCornerSVG("tr")}
        ${getHadisCornerSVG("bl")}
        ${getHadisCornerSVG("br")}

        <div class="hadis-card-top">
          <button type="button" class="hadis-num-pill" title="Hadis numarasına git (1–1372)">
            <span class="hadis-num-title"></span>
            <span class="hadis-num-counter">${idx + 1} / ${total}</span>
          </button>
          <div class="hadis-topics-row">
            <span class="hadis-topic-chip">Ana Konu: <strong class="hadis-main-topic"></strong></span>
            <span class="hadis-topic-chip sub">Alt Konu: <strong class="hadis-sub-topic"></strong></span>
          </div>
        </div>

        <div class="hadis-body-scroll">
          <p class="hadis-text-block"></p>
          <div class="hadis-source-block">
            <svg class="hadis-ornament-svg" viewBox="0 0 140 20" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">
              <line x1="6" y1="10" x2="54" y2="10" stroke-opacity="0.55" />
              <path d="M58 10 L70 3 L82 10 L70 17 Z" fill="currentColor" fill-opacity="0.16" />
              <circle cx="70" cy="10" r="2.2" fill="currentColor" />
              <line x1="86" y1="10" x2="134" y2="10" stroke-opacity="0.55" />
            </svg>
            <div class="hadis-meta-card" aria-label="Hadis Kaynak ve Râvî Bilgileri"></div>
          </div>
          <div class="verse-note-preview hidden" data-note-preview="hadis:${h.id}"></div>
        </div>

        <div class="hadis-card-actions" role="group" aria-label="Hadis İşlemleri">
          <button type="button" class="verse-card-action-btn btn-hadis-save">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
            </svg>
            <span class="card-action-label">Kaydet</span>
          </button>
          <span class="verse-card-action-sep" aria-hidden="true"></span>
          <button type="button" class="verse-card-action-btn btn-hadis-note" data-note-key="hadis:${h.id}">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20h9"></path>
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
            </svg>
            <span class="card-action-label">Not Al</span>
          </button>
          <span class="verse-card-action-sep" aria-hidden="true"></span>
          <button type="button" class="verse-card-action-btn btn-hadis-share">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="18" cy="5" r="3"></circle>
              <circle cx="6" cy="12" r="3"></circle>
              <circle cx="18" cy="19" r="3"></circle>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
            </svg>
            <span>Paylaş</span>
          </button>
        </div>
      `;

    card.querySelector(".hadis-num-title").textContent = h.title;
    card.querySelector(".hadis-num-pill").addEventListener("click", () => openHadisJumpModal());
    card.querySelector(".hadis-main-topic").textContent = h.mainTopic;
    card.querySelector(".hadis-sub-topic").textContent = h.subTopic;

    const textBlock = card.querySelector(".hadis-text-block");
    const full = h.fullText || "";
    const openQ = (full.match(/“/g) || []).length;
    const closeQ = (full.match(/”/g) || []).length;

    if (openQ > 1 && openQ === closeQ) {
      const parts = full.split(/(“[^”]+”)/g);
      parts.forEach((part) => {
        if (!part) return;
        const span = document.createElement("span");
        span.className = part.startsWith("“") && part.endsWith("”") ? "hadis-quote" : "hadis-narrator";
        span.textContent = part;
        textBlock.appendChild(span);
      });
    } else {
      if (h.narrator) {
        const spNar = document.createElement("span");
        spNar.className = "hadis-narrator";
        spNar.textContent = h.narrator + " ";
        textBlock.appendChild(spNar);
      }
      const spQuote = document.createElement("span");
      spQuote.className = "hadis-quote";
      spQuote.textContent = h.quote || full;
      textBlock.appendChild(spQuote);
      if (h.suffix) {
        const spSuf = document.createElement("span");
        spSuf.className = "hadis-narrator hadis-suffix";
        spSuf.textContent = " " + h.suffix;
        textBlock.appendChild(spSuf);
      }
    }

    renderHadisMetaPanel(card.querySelector(".hadis-meta-card"), h);

    const saveBtn = card.querySelector(".btn-hadis-save");
    const isHadisSaved = !!state.savedHadiths[String(h.id)];
    if (isHadisSaved) {
      saveBtn.classList.add("active");
      const svg = saveBtn.querySelector("svg");
      if (svg) svg.setAttribute("fill", "currentColor");
      const lbl = saveBtn.querySelector(".card-action-label");
      if (lbl) lbl.textContent = "Kaydedildi";
    }
    saveBtn.addEventListener("click", () => {
      toggleSaveHadis(h, saveBtn);
    });

    const hadisNoteKey = makeHadisNoteKey(h.id);
    const existingHadisNote = state.savedNotes[hadisNoteKey];
    const noteBtn = card.querySelector(".btn-hadis-note");
    const notePreviewEl = card.querySelector(".verse-note-preview");
    if (existingHadisNote) {
      noteBtn.classList.add("active");
      const lbl = noteBtn.querySelector(".card-action-label");
      if (lbl) lbl.textContent = "Not Var";
      if (notePreviewEl) {
        notePreviewEl.textContent = `📝 Notunuz: “${existingHadisNote.note.slice(0, 60)}”`;
        notePreviewEl.classList.remove("hidden");
      }
    }
    noteBtn.addEventListener("click", () => {
      openHadisNoteModal(h);
    });
    if (notePreviewEl) {
      notePreviewEl.addEventListener("click", () => {
        openHadisNoteModal(h);
      });
    }

    card.querySelector(".btn-hadis-share").addEventListener("click", () => {
      openHadisShareModal(h);
    });

    slide.appendChild(card);
    return slide;
  }

  let activeHadisTopic = "all";
  let activeHadisList = [];
  let hadisTopicSelectPopulated = false;

  function populateHadisTopicSelect() {
    if (!hadisTopicSelect || hadisTopicSelectPopulated || !HADISLER.length) return;
    const counts = {};
    HADISLER.forEach((h) => {
      const t = (h.mainTopic || "Diğer").trim();
      counts[t] = (counts[t] || 0) + 1;
    });
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    hadisTopicSelect.innerHTML = "";
    const allOpt = document.createElement("option");
    allOpt.value = "all";
    allOpt.textContent = `Tümü (${HADISLER.length.toLocaleString("tr-TR")} Hadis)`;
    hadisTopicSelect.appendChild(allOpt);
    sorted.forEach(([topic, cnt]) => {
      const opt = document.createElement("option");
      opt.value = topic;
      opt.textContent = `${topic} (${cnt})`;
      hadisTopicSelect.appendChild(opt);
    });
    hadisTopicSelect.value = activeHadisTopic;
    hadisTopicSelectPopulated = true;
  }

  function openHadisJumpModal() {
    if (!hadisJumpModal) return;
    const wasHidden = hadisJumpModal.classList.contains("hidden");
    if (hadisJumpInput) {
      hadisJumpInput.max = String(HADISLER.length || 1372);
      hadisJumpInput.value = "";
    }
    hadisJumpModal.classList.remove("hidden");
    if (wasHidden) pushUiHistoryStep({ modal: "hadis-jump" });
    activateModalFocus(hadisJumpModal, hadisJumpInput || btnCloseHadisJumpModal);
  }

  function closeHadisJumpModal(options = {}) {
    if (!hadisJumpModal) return;
    const wasOpen = !hadisJumpModal.classList.contains("hidden");
    hadisJumpModal.classList.add("hidden");
    if (wasOpen) releaseModalFocus(hadisJumpModal);
    if (wasOpen && !options.fromPopState) popUiHistoryStep();
  }

  function jumpToHadisNumber(hadisNum) {
    const targetIdx = HADISLER.findIndex((h) => h.id === hadisNum);
    const idx = targetIdx >= 0 ? targetIdx : Math.max(0, Math.min(HADISLER.length - 1, hadisNum - 1));
    if (activeHadisTopic !== "all") {
      const targetHadis = HADISLER[idx];
      if (!targetHadis || (targetHadis.mainTopic || "").trim() !== activeHadisTopic) {
        activeHadisTopic = "all";
        if (hadisTopicSelect) hadisTopicSelect.value = "all";
      }
    }
    pendingHadisJumpId = HADISLER[idx] ? HADISLER[idx].id : null;
    renderHadisView();
    showToast(`${hadisNum}. Hadis-i Şerif açıldı`);
  }

  function appendHadisBatch(upToIndex) {
    if (!hadisFeed) return;
    const list = activeHadisList.length ? activeHadisList : HADISLER;
    const total = list.length;
    const target = Math.min(total, upToIndex);
    if (hadisRenderedCount >= target) return;
    const fragment = document.createDocumentFragment();
    for (let i = hadisRenderedCount; i < target; i++) {
      fragment.appendChild(createHadisSlideElement(list[i], i, total));
    }
    hadisFeed.appendChild(fragment);
    hadisRenderedCount = target;
  }

  let hadisScrollSaveTimer = null;

  function renderHadisView() {
    if (!hadisFeed) return;
    populateHadisTopicSelect();
    if (hadisTopicSelect) hadisTopicSelect.value = activeHadisTopic;

    const isFiltered = activeHadisTopic !== "all";
    activeHadisList = isFiltered
      ? HADISLER.filter((h) => (h.mainTopic || "").trim() === activeHadisTopic)
      : HADISLER;

    const total = activeHadisList.length;
    if (headerSubtitle && currentView === "hadis") {
      headerSubtitle.textContent = isFiltered
        ? `${activeHadisTopic} • ${total} Hadis`
        : `${HADISLER.length.toLocaleString("tr-TR")} Hadis-i Şerif`;
    }

    const jumpIdx = pendingHadisJumpId != null
      ? activeHadisList.findIndex((x) => x.id === pendingHadisJumpId)
      : -1;
    pendingHadisJumpId = null;

    const savedIdx = isFiltered ? 0 : Math.max(0, Math.min(total - 1, state.lastHadisIndex || 0));
    const startIdx = jumpIdx >= 0 ? jumpIdx : savedIdx;

    if (!isFiltered && jumpIdx >= 0) {
      state.lastHadisIndex = jumpIdx;
      saveState();
      renderHomeStats();
    }

    hadisFeed.innerHTML = "";
    hadisRenderedCount = 0;

    const initialCount = Math.min(total, startIdx + HADIS_BATCH_SIZE);
    appendHadisBatch(initialCount);

    hadisFeed.style.scrollBehavior = "auto";
    if (startIdx > 0 && hadisFeed.children[startIdx]) {
      hadisFeed.children[startIdx].scrollIntoView({ behavior: "auto", block: "start" });
      requestAnimationFrame(() => {
        if (hadisFeed.children[startIdx]) {
          hadisFeed.children[startIdx].scrollIntoView({ behavior: "auto", block: "start" });
        }
      });
    } else {
      hadisFeed.scrollTop = 0;
    }

    if (hadisSwipeHint) {
      hadisSwipeHint.classList.toggle("hidden", total <= 1 || startIdx > 0);
      hadisSwipeHint.classList.remove("fade-out");
      if (startIdx === 0) {
        setTimeout(() => hadisSwipeHint.classList.add("fade-out"), 3200);
      }
    }

    hadisFeed.onscroll = () => {
      if (hadisSwipeHint && hadisFeed.scrollTop > 40) {
        hadisSwipeHint.classList.add("fade-out");
      }
      if (
        hadisRenderedCount < total &&
        hadisFeed.scrollTop + hadisFeed.clientHeight >= hadisFeed.scrollHeight - hadisFeed.clientHeight * 4
      ) {
        appendHadisBatch(hadisRenderedCount + HADIS_BATCH_SIZE);
      }
      if (!isFiltered && hadisFeed.clientHeight > 0) {
        clearTimeout(hadisScrollSaveTimer);
        hadisScrollSaveTimer = setTimeout(() => {
          const curIdx = Math.max(
            0,
            Math.min(total - 1, Math.round(hadisFeed.scrollTop / hadisFeed.clientHeight))
          );
          if (curIdx !== state.lastHadisIndex) {
            state.lastHadisIndex = curIdx;
            recordOnboardingActivity("hadith", curIdx);
            saveState();
            renderHomeStats();
          }
        }, 160);
      }
    };
  }

  // ==================== STUDIO AUDIO PLAYER (ALL 114 SURAHS + MEDIA SESSION API) ====================
  const AUDIO_CDN_BASE = "https://cdn.jsdelivr.net/gh/1newsimplestudio-maker/rehberim-kuran-audio@main";

  function pad3(n) {
    return String(n).padStart(3, "0");
  }

  function hasSurahAudio(surahId) {
    const id = Number(surahId);
    return Number.isInteger(id) && id >= 1 && id <= 114;
  }

  function hasVerseAudio(surahId, verseIndex) {
    return hasSurahAudio(surahId) && Number(verseIndex) >= 1;
  }

  function getVerseAudioUrl(surahId, verseIndex) {
    const base = (audioManifest && audioManifest.baseUrl ? audioManifest.baseUrl : AUDIO_CDN_BASE).replace(/\/+$/, "");
    return `${base}/${pad3(surahId)}/${pad3(verseIndex)}.mp3`;
  }

  function scrollReaderToVerseIndex(surah, idx) {
    if (!surah || idx < 0 || idx >= surah.verses.length) return;
    activeVerseIdx = idx;
    state.surahProgress[surah.id] = idx;
    saveState();
    if (state.readingMode === "list" && verseListView) {
      const listItem = verseListView.querySelector(`[data-verse-idx="${idx}"]`);
      if (listItem) listItem.scrollIntoView({ behavior: "smooth", block: "center" });
    } else if (verseFeed && verseFeed.children[idx]) {
      verseFeed.children[idx].scrollIntoView({ behavior: "smooth", block: "start" });
    }
    syncDrawerVerseState();
  }

  function formatAudioTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, "0")}`;
  }

  function syncAudioMiniBarUI() {
    const isPlaying = !quranAudio.paused && !quranAudio.ended && !!quranAudio.src;
    if (iconAudioPlay) iconAudioPlay.classList.toggle("hidden", isPlaying);
    if (iconAudioPause) iconAudioPause.classList.toggle("hidden", !isPlaying);
    if (btnAudioSpeed) btnAudioSpeed.textContent = `${state.audioSpeed}x`;
    if (btnAudioAuto) btnAudioAuto.classList.toggle("active", !!state.audioAutoAdvance);

    const activeKey = `${audioCurrentSurahId}:${audioCurrentSlideIdx}`;
    [verseFeed, verseListView].filter(Boolean).forEach((container) => {
      container.querySelectorAll(".btn-card-listen, .btn-list-listen").forEach((btn) => {
        const isThis = btn.dataset.audioKey === activeKey;
        const activeNow = isThis && isPlaying;
        btn.classList.toggle("active", activeNow);
        const lbl = btn.querySelector(".card-action-label");
        if (lbl) lbl.textContent = activeNow ? "Duraklat" : "Dinle";
        const svg = btn.querySelector("svg");
        if (svg) {
          svg.innerHTML = activeNow
            ? '<rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect>'
            : '<polygon points="6 4 20 12 6 20 6 4"></polygon>';
        }
      });
    });
  }

  function updateMediaSessionPlaybackState(playbackState) {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.playbackState = playbackState;
    } catch (e) {}
  }

  function updateMediaSessionPositionState() {
    if (!("mediaSession" in navigator) || typeof navigator.mediaSession.setPositionState !== "function") return;
    try {
      const dur = quranAudio.duration;
      if (!dur || !Number.isFinite(dur) || dur <= 0) return;
      const pos = Math.min(dur, Math.max(0, quranAudio.currentTime || 0));
      const rate = Math.max(0.5, Math.min(2, quranAudio.playbackRate || state.audioSpeed || 1.25));
      navigator.mediaSession.setPositionState({ duration: dur, playbackRate: rate, position: pos });
    } catch (e) {}
  }

  let mediaSessionHandlers = {};

  function updateMediaSession(surah, verse, slideIdx) {
    if (!("mediaSession" in navigator)) return;
    try {
      const origin = window.location.origin && window.location.origin !== "null" ? window.location.origin + "/" : "";
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${surah.id}. ${surah.name} Sûresi • ${verse.verseNumber}. Âyet`,
        artist: "Rehber Kur'an • Türkçe Meal",
        album: `${surah.name} Sûresi`,
        artwork: [
          { src: `${origin}icon-192.png?v=39`, sizes: "192x192", type: "image/png" },
          { src: `${origin}icon-512.png?v=39`, sizes: "512x512", type: "image/png" }
        ]
      });

      const handlers = {
        play: () => {
          quranAudio.playbackRate = state.audioSpeed || 1.25;
          quranAudio.play().catch(() => showToast("Ses yüklenemedi, internet bağlantınızı kontrol edin"));
        },
        pause: () => {
          quranAudio.pause();
        },
        previoustrack: () => {
          if (slideIdx > 0) {
            scrollReaderToVerseIndex(surah, slideIdx - 1);
            playVerseAudioAt(surah, slideIdx - 1);
          }
        },
        nexttrack: () => {
          if (slideIdx + 1 < surah.verses.length) {
            scrollReaderToVerseIndex(surah, slideIdx + 1);
            playVerseAudioAt(surah, slideIdx + 1);
          }
        },
        seekbackward: (details) => {
          const skip = (details && details.seekOffset) || 5;
          if (Number.isFinite(quranAudio.currentTime)) {
            quranAudio.currentTime = Math.max(0, quranAudio.currentTime - skip);
            updateMediaSessionPositionState();
          }
        },
        seekforward: (details) => {
          const skip = (details && details.seekOffset) || 5;
          if (Number.isFinite(quranAudio.duration)) {
            quranAudio.currentTime = Math.min(quranAudio.duration, quranAudio.currentTime + skip);
            updateMediaSessionPositionState();
          }
        },
        seekto: (details) => {
          if (details && typeof details.seekTime === "number" && Number.isFinite(quranAudio.duration)) {
            quranAudio.currentTime = Math.min(quranAudio.duration, Math.max(0, details.seekTime));
            updateMediaSessionPositionState();
          }
        },
        stop: () => {
          stopVerseAudio(true);
        }
      };

      mediaSessionHandlers = handlers;
      Object.keys(handlers).forEach((action) => {
        try {
          navigator.mediaSession.setActionHandler(action, handlers[action]);
        } catch (err) {}
      });
    } catch (e) {}
  }

  window.__triggerMediaSessionAction = function (action, details) {
    if (mediaSessionHandlers && typeof mediaSessionHandlers[action] === "function") {
      mediaSessionHandlers[action](details);
      return true;
    }
    return false;
  };

  function playVerseAudioAt(surah, slideIdx) {
    const verse = surah && surah.verses[slideIdx];
    if (!verse || !hasVerseAudio(surah.id, verse.index)) return;

    audioCurrentSurahId = surah.id;
    audioCurrentSlideIdx = slideIdx;
    if (audioMiniBar) audioMiniBar.classList.remove("hidden");
    if (audioTrackLabel) audioTrackLabel.textContent = `${surah.name} • ${verse.verseNumber}. Âyet`;
    if (audioProgressFill) audioProgressFill.style.width = "0%";
    if (audioTimeLabel) audioTimeLabel.textContent = "0:00";

    quranAudio.src = getVerseAudioUrl(surah.id, verse.index);
    quranAudio.playbackRate = state.audioSpeed || 1.25;
    updateMediaSession(surah, verse, slideIdx);
    updateMediaSessionPlaybackState("playing");
    syncAudioMiniBarUI();
    quranAudio.play().catch(() => {
      updateMediaSessionPlaybackState("paused");
      syncAudioMiniBarUI();
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        showToast("Ses yüklenemedi, internet bağlantınızı kontrol edin");
      }
    });
  }

  function togglePlayVerseAt(surah, slideIdx) {
    if (audioCurrentSurahId === surah.id && audioCurrentSlideIdx === slideIdx && quranAudio.src) {
      if (quranAudio.paused || quranAudio.ended) {
        if (quranAudio.ended) quranAudio.currentTime = 0;
        quranAudio.playbackRate = state.audioSpeed || 1.25;
        quranAudio.play().catch(() => showToast("Ses yüklenemedi, internet bağlantınızı kontrol edin"));
      } else {
        quranAudio.pause();
      }
      return;
    }
    playVerseAudioAt(surah, slideIdx);
  }

  function stopVerseAudio(hideBar = true) {
    try {
      quranAudio.pause();
      quranAudio.removeAttribute("src");
      quranAudio.load();
    } catch (e) {}
    audioCurrentSurahId = null;
    audioCurrentSlideIdx = -1;
    if (hideBar && audioMiniBar) audioMiniBar.classList.add("hidden");
    if (audioProgressFill) audioProgressFill.style.width = "0%";
    if (audioTimeLabel) audioTimeLabel.textContent = "0:00";
    updateMediaSessionPlaybackState("none");
    syncAudioMiniBarUI();
  }

  const REMOTE_AUDIO_MANIFEST_URL =
    "https://cdn.jsdelivr.net/gh/1newsimplestudio-maker/rehberim-kuran-audio@main/manifest.json";

  function loadAudioManifest() {
    fetch(REMOTE_AUDIO_MANIFEST_URL + "?cb=" + Date.now(), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.surahs) {
          audioManifest = data;
          if (currentView === "surahs") renderSurahList(false);
          return;
        }
        throw new Error("Remote manifest empty");
      })
      .catch(() => {
        fetch("audio/manifest.json?cb=" + Date.now(), { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data && data.surahs) {
              audioManifest = data;
              if (currentView === "surahs") renderSurahList(false);
            }
          })
          .catch(() => {});
      });
  }

  function cleanupLegacyAdminStorage() {
    try {
      localStorage.removeItem("rehberim_kuran_admin_overrides_v1");
      localStorage.removeItem("rehberim_kuran_admin_verified_v1");
      localStorage.removeItem("rehberim_kuran_admin_gh_cfg_v1");
      if (window.indexedDB && typeof indexedDB.deleteDatabase === "function") {
        indexedDB.deleteDatabase("RehberimKuranAdminDB");
      }
    } catch (e) {}
  }

  // Initialize App
  function init() {
    cleanupLegacyAdminStorage();
    initBrowserHistoryBase();
    loadState();
    applyTheme(state.theme);
    applyFontFamily(state.fontFamily);
    applyFontSize(state.fontSize);
    applyKeepAwakeUI();
    applyDailyGoalUI();
    syncShareOptionButtons();
    bindEvents();
    initCloudSyncSupport();
    initPwaSupport();
    setTimeout(() => checkLocalReligiousDayNotification(), 2500);
    loadAudioManifest();
    syncAudioMiniBarUI();
    if (!SURAHS || SURAHS.length === 0) {
      fetch("quran_data.json?v=48")
        .then((res) => res.json())
        .then((data) => {
          if (Array.isArray(data) && data.length > 0) {
            window.QURAN_DATA = data;
            SURAHS = data;
            cachedSearchIndex = null;
            renderHomeStats();
            handleDeepLinkQuery();
            if (currentView === "surahs") renderSurahList(true);
            if (currentView === "search") executeGlobalSearch();
          }
        })
        .catch((err) => console.error("Veri yüklenemedi:", err));
    } else {
      renderHomeStats();
      handleDeepLinkQuery();
    }
  }

  function runSplashIntro() {
    const splashEl = document.getElementById("splash-screen");
    const appShellEl = document.getElementById("app-shell");
    if (!splashEl || isRunningAsInstalledApp() || document.documentElement.classList.contains("is-installed-app")) {
      document.documentElement.classList.remove("splash-pending");
      if (splashEl) splashEl.classList.add("is-done");
      return;
    }

    let finished = false;
    const finishSplash = () => {
      if (finished) return;
      finished = true;
      document.documentElement.classList.remove("splash-pending");
      splashEl.classList.add("is-exiting");
      if (appShellEl) {
        appShellEl.classList.add("app-reveal");
        setTimeout(() => appShellEl.classList.remove("app-reveal"), 950);
      }
      setTimeout(() => {
        splashEl.classList.add("is-done");
      }, 700);
    };

    const duration = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 450 : 2000;
    const timer = setTimeout(finishSplash, duration);
    splashEl.addEventListener("click", () => {
      clearTimeout(timer);
      finishSplash();
    });
  }

  init();
  runSplashIntro();
})();

