(function () {
  "use strict";

  let SURAHS = window.QURAN_DATA || [];
  const STORAGE_KEY = "huzur_kuran_app_state_v1";

  // Default persistent state
  const state = {
    theme: "light",
    fontSize: 22,
    fontFamily: "nunito",
    ttsRate: 1.0,
    ttsAutoNext: true,
    ttsVoiceURI: "__google_neural_tr__",
    ttsVoiceUserPicked: false,
    readSurahs: {},       // { [surahId]: true }
    surahProgress: {},    // { [surahId]: verseBlockIndex (0-based) }
    lastActiveSurah: null,
    savedVerses: {},      // { [key]: { key, surahId, surahName, verseNumber, text, savedAt } }
    savedNotes: {}        // { [key]: { key, surahId, surahName, verseNumber, text, note, updatedAt } }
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
        if (parsed.theme === "dark" || parsed.theme === "light") state.theme = parsed.theme;
        if (typeof parsed.fontSize === "number") state.fontSize = Math.min(32, Math.max(16, parsed.fontSize));
        if (parsed.fontFamily && FONT_MAP[parsed.fontFamily]) state.fontFamily = parsed.fontFamily;
        if (typeof parsed.ttsRate === "number") state.ttsRate = Math.min(1.8, Math.max(0.6, parsed.ttsRate));
        if (typeof parsed.ttsAutoNext === "boolean") state.ttsAutoNext = parsed.ttsAutoNext;
        if (typeof parsed.ttsVoiceUserPicked === "boolean") state.ttsVoiceUserPicked = parsed.ttsVoiceUserPicked;
        if (state.ttsVoiceUserPicked && typeof parsed.ttsVoiceURI === "string" && parsed.ttsVoiceURI) {
          state.ttsVoiceURI = parsed.ttsVoiceURI;
        } else {
          state.ttsVoiceURI = "__google_neural_tr__";
        }
        if (parsed.readSurahs && typeof parsed.readSurahs === "object") state.readSurahs = parsed.readSurahs;
        if (parsed.surahProgress && typeof parsed.surahProgress === "object") state.surahProgress = parsed.surahProgress;
        if (parsed.lastActiveSurah) state.lastActiveSurah = parsed.lastActiveSurah;
        if (parsed.savedVerses && typeof parsed.savedVerses === "object") state.savedVerses = parsed.savedVerses;
        if (parsed.savedNotes && typeof parsed.savedNotes === "object") state.savedNotes = parsed.savedNotes;
      }
    } catch (e) {
      console.warn("State yüklenemedi:", e);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn("State kaydedilemedi:", e);
    }
  }

  // Current UI navigation state
  let currentView = "home"; // 'home' | 'surahs' | 'reader' | 'hadis' | 'saved-verses' | 'saved-notes'
  let viewHistory = [];
  let activeSurah = null;
  let activeVerseIdx = 0;
  let surahFilter = "all";
  let surahSearchQuery = "";
  let readerObserver = null;
  let modalTargetVerse = null; // { surah, verse, idx }

  // DOM Elements
  const htmlEl = document.documentElement;
  const metaThemeColor = document.getElementById("meta-theme-color");
  const btnBack = document.getElementById("btn-back");
  const headerTitle = document.getElementById("header-title");
  const headerSubtitle = document.getElementById("header-subtitle");
  const btnJumpVerse = document.getElementById("btn-jump-verse");
  const readerCounterPill = document.getElementById("reader-counter-pill");

  // Settings DOM
  const btnSettings = document.getElementById("btn-settings");
  const settingsPopover = document.getElementById("settings-popover");
  const settingsBackdrop = document.getElementById("settings-backdrop");
  const btnCloseSettings = document.getElementById("btn-close-settings");
  const btnThemeLight = document.getElementById("btn-theme-light");
  const btnThemeDark = document.getElementById("btn-theme-dark");
  const btnFontDecrease = document.getElementById("btn-font-decrease");
  const btnFontIncrease = document.getElementById("btn-font-increase");
  const fontSizeSlider = document.getElementById("font-size-slider");
  const fontSizeLabel = document.getElementById("font-size-label");
  const fontFamilyBtns = document.querySelectorAll(".font-family-option");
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

  // Audio / TTS DOM
  const topAudioControls = document.getElementById("top-audio-controls");
  const btnTopSpeed = document.getElementById("btn-top-speed");
  const btnTopTts = document.getElementById("btn-top-tts");
  const topTtsLabel = document.getElementById("top-tts-label");
  const drawerBtnTts = document.getElementById("drawer-btn-tts");
  const drawerTtsTitle = document.getElementById("drawer-tts-title");
  const drawerTtsSub = document.getElementById("drawer-tts-sub");
  const ttsRateLabel = document.getElementById("tts-rate-label");
  const btnRateDecrease = document.getElementById("btn-rate-decrease");
  const btnRateIncrease = document.getElementById("btn-rate-increase");
  const ttsRateSlider = document.getElementById("tts-rate-slider");
  const speedPresetBtns = document.querySelectorAll(".speed-preset-btn");
  const chkTtsAutonext = document.getElementById("chk-tts-autonext");
  const voiceSelectWrap = document.getElementById("voice-select-wrap");
  const ttsVoiceSelect = document.getElementById("tts-voice-select");

  // Home DOM
  const homeProgressText = document.getElementById("home-progress-text");
  const homeProgressPercent = document.getElementById("home-progress-percent");
  const homeProgressFill = document.getElementById("home-progress-fill");
  const homeNextSurahBadge = document.getElementById("home-next-surah-badge");
  const btnGoSurahs = document.getElementById("btn-go-surahs");
  const btnQuickResume = document.getElementById("btn-quick-resume");
  const quickResumeTarget = document.getElementById("quick-resume-target");
  const menuTurkceKuran = document.getElementById("menu-turkce-kuran");
  const menuHadis = document.getElementById("menu-hadis");
  const menuSavedVerses = document.getElementById("menu-saved-verses");
  const menuSavedNotes = document.getElementById("menu-saved-notes");
  const menuKuranCount = document.getElementById("menu-kuran-count");
  const menuSavedCount = document.getElementById("menu-saved-count");
  const menuNotesCount = document.getElementById("menu-notes-count");

  // Surah List DOM
  const surahSearchInput = document.getElementById("surah-search-input");
  const surahListContainer = document.getElementById("surah-list-container");
  const filterTabs = document.querySelectorAll(".filter-tab");

  // Reader DOM
  const verseFeed = document.getElementById("verse-feed");
  const swipeHint = document.getElementById("swipe-hint");

  // Saved Views DOM
  const savedVersesContainer = document.getElementById("saved-verses-container");
  const savedNotesContainer = document.getElementById("saved-notes-container");
  const btnHadisBackHome = document.getElementById("btn-hadis-back-home");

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
  const shareCanvas = document.getElementById("share-canvas");
  const btnCloseShareModal = document.getElementById("btn-close-share-modal");
  const btnNativeShare = document.getElementById("btn-native-share");
  const btnDownloadCard = document.getElementById("btn-download-card");
  const btnShareWhatsapp = document.getElementById("btn-share-whatsapp");
  const btnShareTwitter = document.getElementById("btn-share-twitter");
  const btnShareTelegram = document.getElementById("btn-share-telegram");
  const btnCopyVerse = document.getElementById("btn-copy-verse");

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
    const lowerName = surahName.toLocaleLowerCase("tr-TR");
    return `(${lowerName} sûresi, ${verseNumber}. âyet)`;
  }

  // Find the next unread surah in order 1..114
  function getNextSurahToContinue() {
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
    state.theme = theme;
    htmlEl.setAttribute("data-theme", theme);
    if (metaThemeColor) {
      metaThemeColor.setAttribute("content", theme === "dark" ? "#0B1512" : "#FAF6EE");
    }
    if (window.AndroidNative && typeof window.AndroidNative.setStatusBarTheme === "function") {
      try {
        window.AndroidNative.setStatusBarTheme(theme === "dark");
      } catch (e) {}
    }
    btnThemeLight.classList.toggle("active", theme === "light");
    btnThemeDark.classList.toggle("active", theme === "dark");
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

  function applyFontSize(size) {
    const clamped = Math.min(32, Math.max(16, Number(size) || 22));
    state.fontSize = clamped;
    htmlEl.style.setProperty("--verse-font-size", `${clamped}px`);
    fontSizeSlider.value = String(clamped);

    let sizeDesc = "Orta";
    if (clamped <= 18) sizeDesc = "Küçük";
    else if (clamped >= 25 && clamped <= 28) sizeDesc = "Büyük";
    else if (clamped > 28) sizeDesc = "Çok Büyük";
    fontSizeLabel.textContent = `${sizeDesc} (${clamped}px)`;
    saveState();
    if (currentView === "reader") {
      requestAnimationFrame(() => fitVisibleVerses());
    }
  }

  // ==================== FLUENT TURKISH TTS ENGINE ====================
  const GOOGLE_NEURAL_VOICE_URI = "__google_neural_tr__";
  const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
  let turkishVoices = [];
  let isTtsPlaying = false;
  let ttsQueue = [];
  let ttsCurrentSentenceIdx = 0;
  let ttsSessionId = 0;
  let currentTtsAudio = null;

  function scoreTurkishVoice(v) {
    const name = (v.name || "").toLowerCase();
    let score = 0;
    if ((v.lang || "").toLowerCase().startsWith("tr")) score += 50;
    if (name.includes("natural") || name.includes("online") || name.includes("neural")) score += 40;
    if (name.includes("emel") || name.includes("ahmet")) score += 30;
    if (name.includes("google")) score += 25;
    if (name.includes("yelda") || name.includes("cem") || name.includes("filiz")) score += 20;
    if (name.includes("tolga")) score -= 15; // Legacy SAPI voice drops circumflex vowels unless adapted
    if (v.default) score += 5;
    return score;
  }

  function loadTurkishVoices() {
    if ( synth ) {
      const all = synth.getVoices() || [];
      const tr = all.filter((v) => {
        const l = (v.lang || "").toLowerCase();
        const n = (v.name || "").toLowerCase();
        return l.startsWith("tr") || n.includes("turkish") || n.includes("türkçe") || n.includes("turkce");
      });
      tr.sort((a, b) => scoreTurkishVoice(b) - scoreTurkishVoice(a));
      turkishVoices = tr;
    }

    if (!state.ttsVoiceUserPicked || !state.ttsVoiceURI) {
      state.ttsVoiceURI = GOOGLE_NEURAL_VOICE_URI;
    } else if (
      state.ttsVoiceURI !== GOOGLE_NEURAL_VOICE_URI &&
      turkishVoices.length > 0 &&
      !turkishVoices.some((v) => v.voiceURI === state.ttsVoiceURI)
    ) {
      state.ttsVoiceURI = GOOGLE_NEURAL_VOICE_URI;
    }

    if (voiceSelectWrap && ttsVoiceSelect) {
      voiceSelectWrap.classList.remove("hidden");
      ttsVoiceSelect.innerHTML = "";

      const neuralOpt = document.createElement("option");
      neuralOpt.value = GOOGLE_NEURAL_VOICE_URI;
      neuralOpt.textContent = "Doğal Türkçe Ses — Akıcı (Önerilen)";
      if (state.ttsVoiceURI === GOOGLE_NEURAL_VOICE_URI) neuralOpt.selected = true;
      ttsVoiceSelect.appendChild(neuralOpt);

      turkishVoices.forEach((v) => {
        const opt = document.createElement("option");
        opt.value = v.voiceURI;
        opt.textContent = v.name.replace(/Microsoft |Online \(Natural\) - /g, "");
        if (v.voiceURI === state.ttsVoiceURI) opt.selected = true;
        ttsVoiceSelect.appendChild(opt);
      });
    }
  }

  if (synth) {
    loadTurkishVoices();
    if (typeof synth.onvoiceschanged !== "undefined") {
      synth.onvoiceschanged = loadTurkishVoices;
    }
  } else {
    loadTurkishVoices();
  }

  // Normalize Quran Turkish meal text while PRESERVING Turkish circumflex vowels (â, î, û)
  // so soft consonants (ince k, g, l) and lengthened vowels (uzatma) are pronounced accurately.
  function normalizeForTurkishTTS(rawText) {
    if (!rawText) return "";
    let t = rawText;

    // Strip quotation marks so TTS never says "tırnak"
    t = t.replace(/[“”"«»]/g, "");

    // Convert parenthetical explanations into natural comma pauses
    t = t.replace(/\(\s*/g, ", ").replace(/\s*\)/g, ", ");

    // Smooth Arabic-origin glottal apostrophes inside word roots while keeping circumflex vowels intact
    const wordReplacements = [
      [/Kur[’']an/gi, "Kurân"],
      [/Kur[’']ân/gi, "Kurân"],
      [/mü[’']min/gi, "mümin"],
      [/me[’']âl/gi, "meâl"],
      [/va[’']d/gi, "vad"],
      [/En[’']âm/gi, "Enâm"],
      [/A[’']râf/gi, "Arâf"],
      [/Ra[’']d/gi, "Rad"],
      [/Şu[’']arâ/gi, "Şuarâ"],
      [/Me[’']âric/gi, "Meâric"],
      [/Mâ[’']ûn/gi, "Mâûn"],
      [/Kâri[’']a/gi, "Kâria"],
      [/Vâkı[’']a/gi, "Vâkıa"],
      [/Nâzi[’']ât/gi, "Nâziât"],
      [/Sebe[’']/gi, "Sebe"],
      [/Nebe[’']/gi, "Nebe"],
      [/A[’']lâ/gi, "Alâ"],
      [/Cum[’']a/gi, "Cuma"],
      [/mes[’']ul/gi, "mesul"]
    ];
    wordReplacements.forEach(([rgx, rep]) => {
      t = t.replace(rgx, rep);
    });

    // Lowercase uppercase circumflex vowels (Â -> â, Î -> î, Û -> û) so case-sensitive
    // Turkish TTS lexicons always recognize words like "Âlemlerin" -> "âlemlerin"
    t = t
      .replace(/Â/g, "â")
      .replace(/Î/g, "î")
      .replace(/Û/g, "û");

    // Clean up repeated punctuation or commas
    t = t.replace(/,\s*,/g, ",").replace(/\s+([,.;:!?])/g, "$1").replace(/,\s*([.;!?])/g, "$1");
    t = t.replace(/\s{2,}/g, " ").trim();
    return t;
  }

  // Legacy Windows offline "Microsoft Tolga" SAPI engine has a character-table bug where
  // U+00E2 (â), U+00EE (î), U+00FB (û) are skipped as 0-byte silent characters.
  // When falling back to Tolga, convert circumflex vowels into lengthened Turkish vowels.
  function adaptTextForLegacyTolga(text) {
    return text
      .replace(/[Ââ]/g, "aa")
      .replace(/[Îî]/g, "ii")
      .replace(/[Ûû]/g, "uu")
      .replace(/a{3,}/g, "aa")
      .replace(/i{3,}/g, "ii")
      .replace(/u{3,}/g, "uu");
  }

  function splitIntoSentences(text) {
    const cleaned = normalizeForTurkishTTS(text);
    if (!cleaned) return [];
    // Split on sentence boundaries (. ! ? ;) while keeping chunks <= 165 chars for TTS streaming
    const rawParts = cleaned.match(/[^.!?;]+[.!?;]*/g) || [cleaned];
    const chunks = [];
    rawParts.forEach((part) => {
      const p = part.trim();
      if (!p) return;
      if (p.length <= 165) {
        chunks.push(p);
      } else {
        // Split long sentences on commas first
        const clauses = p.split(/,\s*/);
        let buf = "";
        clauses.forEach((cl) => {
          const candidate = buf ? `${buf}, ${cl}` : cl;
          if (candidate.length > 155 && buf) {
            chunks.push(buf);
            buf = cl;
          } else {
            buf = candidate;
          }
        });
        if (buf) {
          if (buf.length <= 165) {
            chunks.push(buf);
          } else {
            // Split extra-long comma-less clauses on word boundaries
            const words = buf.split(/\s+/);
            let wBuf = "";
            words.forEach((w) => {
              const cand = wBuf ? `${wBuf} ${w}` : w;
              if (cand.length > 155 && wBuf) {
                chunks.push(wBuf);
                wBuf = w;
              } else {
                wBuf = cand;
              }
            });
            if (wBuf) chunks.push(wBuf);
          }
        }
      }
    });
    return chunks.length ? chunks : [cleaned];
  }

  function formatRateText(r) {
    return `${Number(r).toFixed(r % 0.25 === 0 && r % 0.5 !== 0 ? 2 : 1).replace(/\.0$/, ".0")}x`;
  }

  function applyTtsRate(newRate, announce = false) {
    const clamped = Math.round(Math.min(1.8, Math.max(0.6, Number(newRate) || 1.0)) * 20) / 20;
    state.ttsRate = clamped;
    saveState();

    const rateStr = `${clamped % 1 === 0 ? clamped.toFixed(1) : clamped}x`;
    if (btnTopSpeed) btnTopSpeed.textContent = rateStr;
    if (ttsRateSlider) ttsRateSlider.value = String(clamped);

    let speedDesc = "Normal";
    if (clamped < 0.9) speedDesc = "Yavaş";
    else if (clamped > 1.1 && clamped <= 1.35) speedDesc = "Hızlı";
    else if (clamped > 1.35) speedDesc = "Çok Hızlı";
    if (ttsRateLabel) ttsRateLabel.textContent = `${speedDesc} (${rateStr})`;

    speedPresetBtns.forEach((btn) => {
      btn.classList.toggle("active", Math.abs(Number(btn.dataset.rate) - clamped) < 0.03);
    });

    if (announce) {
      showToast(`Sesli okuma hızı: ${rateStr}`);
    }

    if (isTtsPlaying) {
      updateTtsUI();
      if (currentTtsAudio) {
        currentTtsAudio.playbackRate = clamped;
        currentTtsAudio.defaultPlaybackRate = clamped;
      } else if (synth) {
        speakSentenceAt(ttsCurrentSentenceIdx);
      }
    }
  }

  function updateTtsUI() {
    if (btnTopTts) {
      btnTopTts.classList.toggle("playing", isTtsPlaying);
      const playIcon = btnTopTts.querySelector(".icon-tts-play");
      const stopIcon = btnTopTts.querySelector(".icon-tts-stop");
      if (playIcon) playIcon.classList.toggle("hidden", isTtsPlaying);
      if (stopIcon) stopIcon.classList.toggle("hidden", !isTtsPlaying);
    }
    if (topTtsLabel) {
      topTtsLabel.textContent = isTtsPlaying ? "Durdur" : "Dinle";
    }
    if (drawerBtnTts) {
      drawerBtnTts.classList.toggle("active", isTtsPlaying);
    }
    if (drawerTtsTitle) {
      drawerTtsTitle.textContent = isTtsPlaying ? "Sesli Okumayı Durdur" : "Sesli Oku";
    }
    if (drawerTtsSub) {
      drawerTtsSub.textContent = isTtsPlaying
        ? `Okunuyor (${state.ttsRate}x hızında)...`
        : "Ayeti Türkçe sesli dinle";
    }
  }

  function stopCurrentAudioElement() {
    if (currentTtsAudio) {
      try {
        currentTtsAudio.onended = null;
        currentTtsAudio.onerror = null;
        currentTtsAudio.pause();
        currentTtsAudio.removeAttribute("src");
      } catch (e) {}
      currentTtsAudio = null;
    }
  }

  function stopSpeech() {
    ttsSessionId++;
    isTtsPlaying = false;
    ttsQueue = [];
    ttsCurrentSentenceIdx = 0;
    stopCurrentAudioElement();
    if (window.AndroidNative && typeof window.AndroidNative.stopSpeak === "function") {
      try {
        window.AndroidNative.stopSpeak();
      } catch (e) {}
    }
    if (synth) {
      try {
        synth.cancel();
      } catch (e) {}
    }
    updateTtsUI();
  }

  window.__onAndroidTtsDone = function (sessionStr, idxStr) {
    if (Number(sessionStr) !== ttsSessionId || !isTtsPlaying) return;
    speakSentenceAt(Number(idxStr) + 1);
  };

  function speakSentenceWithWebSpeech(sentenceIdx, mySession) {
    if (!isTtsPlaying || mySession !== ttsSessionId) {
      stopSpeech();
      return;
    }

    if (window.AndroidNative && typeof window.AndroidNative.speak === "function") {
      try {
        window.AndroidNative.speak(
          ttsQueue[sentenceIdx],
          String(state.ttsRate || 1.0),
          String(mySession),
          String(sentenceIdx)
        );
        return;
      } catch (e) {}
    }

    if (!synth) {
      stopSpeech();
      return;
    }

    try {
      synth.cancel();
    } catch (e) {}

    let chosenVoice = null;
    if (turkishVoices.length > 0) {
      chosenVoice = turkishVoices.find((v) => v.voiceURI === state.ttsVoiceURI) || turkishVoices[0];
    }

    const isLegacyTolga = chosenVoice && (chosenVoice.name || "").toLowerCase().includes("tolga");
    const chunkText = isLegacyTolga
      ? adaptTextForLegacyTolga(ttsQueue[sentenceIdx])
      : ttsQueue[sentenceIdx];

    const utter = new SpeechSynthesisUtterance(chunkText);
    utter.lang = "tr-TR";
    utter.rate = state.ttsRate || 1.0;
    utter.pitch = 1.0;
    if (chosenVoice) {
      utter.voice = chosenVoice;
    }

    utter.onend = () => {
      if (mySession !== ttsSessionId || !isTtsPlaying) return;
      speakSentenceAt(sentenceIdx + 1);
    };

    utter.onerror = (ev) => {
      if (ev && (ev.error === "interrupted" || ev.error === "canceled")) return;
      if (mySession !== ttsSessionId) return;
      stopSpeech();
    };

    synth.speak(utter);
  }

  function speakSentenceAt(sentenceIdx) {
    if (!isTtsPlaying) return;
    if (sentenceIdx >= ttsQueue.length) {
      // Finished reading all sentences of the current verse!
      if (state.ttsAutoNext && activeSurah && activeVerseIdx + 1 < activeSurah.verses.length) {
        const nextIdx = activeVerseIdx + 1;
        const nextSlide = verseFeed.children[nextIdx];
        if (nextSlide) {
          activeVerseIdx = nextIdx;
          state.surahProgress[activeSurah.id] = nextIdx;
          saveState();
          updateReaderCounter(activeSurah, nextIdx);
          nextSlide.scrollIntoView({ behavior: "smooth", block: "start" });
          setTimeout(() => {
            if (isTtsPlaying) {
              speakActiveVerse();
            }
          }, 420);
          return;
        }
      }
      stopSpeech();
      return;
    }

    ttsCurrentSentenceIdx = sentenceIdx;
    const mySession = ++ttsSessionId;

    stopCurrentAudioElement();
    if (synth) {
      try {
        synth.cancel();
      } catch (e) {}
    }

    const useGoogleNeural = !state.ttsVoiceURI || state.ttsVoiceURI === GOOGLE_NEURAL_VOICE_URI;
    if (useGoogleNeural) {
      const textChunk = ttsQueue[sentenceIdx];
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=tr&client=tw-ob&q=${encodeURIComponent(textChunk)}`;
      const audio = new Audio();
      audio.referrerPolicy = "no-referrer";
      audio.setAttribute("referrerpolicy", "no-referrer");
      audio.preload = "auto";
      audio.src = url;

      const rate = state.ttsRate || 1.0;
      audio.defaultPlaybackRate = rate;
      audio.playbackRate = rate;
      if ("preservesPitch" in audio) audio.preservesPitch = true;
      if ("mozPreservesPitch" in audio) audio.mozPreservesPitch = true;
      if ("webkitPreservesPitch" in audio) audio.webkitPreservesPitch = true;

      currentTtsAudio = audio;

      audio.onloadedmetadata = () => {
        if (mySession !== ttsSessionId) return;
        audio.playbackRate = state.ttsRate || 1.0;
      };

      audio.onended = () => {
        if (mySession !== ttsSessionId || !isTtsPlaying) return;
        currentTtsAudio = null;
        speakSentenceAt(sentenceIdx + 1);
      };

      audio.onerror = () => {
        if (mySession !== ttsSessionId || !isTtsPlaying) return;
        currentTtsAudio = null;
        // Fallback seamlessly to Web Speech API if offline
        speakSentenceWithWebSpeech(sentenceIdx, mySession);
      };

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          if (mySession !== ttsSessionId || !isTtsPlaying) return;
          currentTtsAudio = null;
          speakSentenceWithWebSpeech(sentenceIdx, mySession);
        });
      }
      return;
    }

    speakSentenceWithWebSpeech(sentenceIdx, mySession);
  }

  function speakActiveVerse() {
    if (!activeSurah || !activeSurah.verses[activeVerseIdx]) return;

    if (turkishVoices.length === 0) {
      loadTurkishVoices();
    }

    const verse = activeSurah.verses[activeVerseIdx];
    ttsQueue = splitIntoSentences(verse.text);
    ttsCurrentSentenceIdx = 0;
    isTtsPlaying = true;
    updateTtsUI();
    speakSentenceAt(0);
  }

  function toggleSpeech() {
    if (isTtsPlaying) {
      stopSpeech();
    } else {
      speakActiveVerse();
    }
  }

  function syncDrawerVerseState() {
    if (!drawerVerseActions) return;
    if (currentView === "reader" && activeSurah && activeSurah.verses[activeVerseIdx]) {
      const verse = activeSurah.verses[activeVerseIdx];
      const vKey = makeVerseKey(activeSurah.id, verse.verseNumber);
      const isSaved = !!state.savedVerses[vKey];
      const existingNote = state.savedNotes[vKey];

      drawerVerseActions.classList.remove("hidden");
      drawerVerseBadge.textContent = `${activeSurah.name} • ${verse.verseNumber}. Âyet`;

      drawerBtnSave.classList.toggle("active", isSaved);
      drawerSaveTitle.textContent = isSaved ? "Kaydedildi" : "Kaydet";
      drawerSaveSub.textContent = isSaved ? "Kaydedilen ayetlerden çıkar" : "Kaydedilen ayetlere ekle";
      const svg = drawerSaveIconWrap.querySelector("svg");
      if (svg) svg.setAttribute("fill", isSaved ? "currentColor" : "none");

      drawerBtnNote.classList.toggle("active", !!existingNote);
      drawerNoteTitle.textContent = existingNote ? "Notu Düzenle" : "Not Al";
      drawerNoteSub.textContent = existingNote ? existingNote.note.slice(0, 42) : "Bu ayet için tefekkür notu yaz";
      updateTtsUI();
    } else {
      drawerVerseActions.classList.add("hidden");
    }
  }

  function toggleSettings(forceOpen) {
    const isHidden = settingsPopover.classList.contains("hidden");
    const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : isHidden;
    if (shouldOpen) {
      syncDrawerVerseState();
    }
    settingsPopover.classList.toggle("hidden", !shouldOpen);
    settingsBackdrop.classList.toggle("hidden", !shouldOpen);
  }

  // ==================== NAVIGATION ====================
  function navigateTo(viewName, pushHistory = true) {
    if (viewName !== "reader" && isTtsPlaying) {
      stopSpeech();
    }
    if (pushHistory && currentView !== viewName) {
      viewHistory.push(currentView);
    }
    currentView = viewName;

    document.querySelectorAll(".view").forEach((el) => {
      el.classList.toggle("active", el.id === `view-${viewName}`);
    });

    btnBack.classList.toggle("hidden", viewName === "home");
    btnJumpVerse.classList.add("hidden");
    if (topAudioControls) {
      topAudioControls.classList.toggle("hidden", viewName !== "reader");
    }
    btnSettings.classList.remove("hidden");

    if (viewName === "home") {
      headerTitle.textContent = "Rehberim: Kur'an";
      headerSubtitle.textContent = "Türkçe Meal & Tefekkür";
      renderHomeStats();
    } else if (viewName === "surahs") {
      headerTitle.textContent = "Sûreler (1 - 114)";
      const nextS = getNextSurahToContinue();
      headerSubtitle.textContent = nextS ? `Sıradaki: ${nextS.id}. ${nextS.name} Sûresi` : "Tüm Sûreler";
      renderSurahList(true);
    } else if (viewName === "reader" && activeSurah) {
      headerTitle.textContent = `${activeSurah.id}. ${activeSurah.name} Sûresi`;
      headerSubtitle.textContent = `${activeSurah.revelationType} Dönemi • ${activeSurah.totalVerses} Âyet`;
    } else if (viewName === "hadis") {
      headerTitle.textContent = "Hadis-i Şerif";
      headerSubtitle.textContent = "Yapım Aşamasında";
    } else if (viewName === "saved-verses") {
      headerTitle.textContent = "Kaydedilen Ayetler";
      headerSubtitle.textContent = `${Object.keys(state.savedVerses).length} Kayıtlı Ayet Kartı`;
      renderSavedVerses();
    } else if (viewName === "saved-notes") {
      headerTitle.textContent = "Kaydedilen Notlar";
      headerSubtitle.textContent = `${Object.keys(state.savedNotes).length} Kayıtlı Tefekkür Notu`;
      renderSavedNotes();
    }
  }

  function goBack() {
    if (viewHistory.length > 0) {
      const prev = viewHistory.pop();
      navigateTo(prev, false);
    } else {
      navigateTo("home", false);
    }
  }

  window.__handleAndroidBack = function () {
    if (!settingsPopover.classList.contains("hidden")) {
      toggleSettings(false);
      return true;
    }
    if (!noteModal.classList.contains("hidden")) {
      closeNoteModal();
      return true;
    }
    if (!shareModal.classList.contains("hidden")) {
      shareModal.classList.add("hidden");
      return true;
    }
    if (!jumpModal.classList.contains("hidden")) {
      jumpModal.classList.add("hidden");
      return true;
    }
    if (currentView !== "home") {
      goBack();
      return true;
    }
    return false;
  };

  // ==================== HOME VIEW ====================
  function renderHomeStats() {
    const readCount = Object.keys(state.readSurahs).filter((k) => state.readSurahs[k]).length;
    const pct = Math.round((readCount / 114) * 100);
    homeProgressText.textContent = `Okunan: ${readCount} / 114 Sûre`;
    homeProgressPercent.textContent = `%${pct}`;
    homeProgressFill.style.width = `${pct}%`;

    const nextSurah = getNextSurahToContinue();
    if (nextSurah) {
      const savedIdx = state.surahProgress[nextSurah.id] || 0;
      const savedVerseObj = nextSurah.verses[savedIdx] || nextSurah.verses[0];
      const vLabel = savedIdx > 0 && savedVerseObj ? ` (${savedVerseObj.verseNumber}. Âyet)` : "";
      if (readCount === 0 && savedIdx === 0) {
        homeNextSurahBadge.textContent = `1. Fâtiha Sûresi ile Başla`;
      } else {
        homeNextSurahBadge.textContent = `Sıradaki: ${nextSurah.id}. ${nextSurah.name} Sûresi${vLabel}`;
      }
    }

    // Quick resume banner if user has a surah in progress or read any surah
    const resumeSurah = nextSurah || SURAHS[0];
    const resumeIdx = state.surahProgress[resumeSurah.id] || 0;
    if (resumeIdx > 0 || readCount > 0) {
      const vObj = resumeSurah.verses[resumeIdx] || resumeSurah.verses[0];
      quickResumeTarget.textContent = `${resumeSurah.id}. ${resumeSurah.name} Sûresi • ${vObj.verseNumber}. Âyet`;
      btnQuickResume.classList.remove("hidden");
      btnQuickResume.onclick = () => openSurahReader(resumeSurah.id);
    } else {
      btnQuickResume.classList.add("hidden");
    }

    menuKuranCount.textContent = `${readCount}/114 Sûre Okundu`;
    menuSavedCount.textContent = `${Object.keys(state.savedVerses).length} Ayet Kayıtlı`;
    menuNotesCount.textContent = `${Object.keys(state.savedNotes).length} Not Kayıtlı`;
  }

  // ==================== SURAH LIST VIEW ====================
  function renderSurahList(scrollToNext = false) {
    const nextSurah = getNextSurahToContinue();
    const nextSurahId = nextSurah ? nextSurah.id : null;

    const q = surahSearchQuery.trim().toLocaleLowerCase("tr-TR");
    const filtered = SURAHS.filter((s) => {
      const isRead = !!state.readSurahs[s.id];
      if (surahFilter === "read" && !isRead) return false;
      if (surahFilter === "unread" && isRead) return false;
      if (!q) return true;
      return (
        String(s.id).includes(q) ||
        s.name.toLocaleLowerCase("tr-TR").includes(q)
      );
    });

    if (filtered.length === 0) {
      surahListContainer.innerHTML = `
        <div class="empty-state-center" style="padding:48px 16px;">
          <p class="empty-state-desc">Aramanızla eşleşen sûre bulunamadı.</p>
        </div>
      `;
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

      let statusBadgeHTML = "";
      if (isNextUp) {
        statusBadgeHTML = `
          <span class="continue-reading-badge">
            Okumaya Devam Et${partialVerseNum ? ` • ${partialVerseNum}. Âyet` : ""}
          </span>
        `;
      } else if (hasPartial) {
        statusBadgeHTML = `
          <span class="partial-progress-badge">
            Kaldığın: ${partialVerseNum}. Âyet
          </span>
        `;
      }

      row.innerHTML = `
        <button class="surah-row-main" type="button" aria-label="${surah.id}. ${surah.name} Sûresini Aç">
          <div class="surah-num-star">${surah.id}</div>
          <div class="surah-info">
            <div class="surah-title-line">
              <span class="surah-name">${surah.name} Sûresi</span>
              ${statusBadgeHTML}
            </div>
            <div class="surah-meta-sub">${surah.revelationType} • ${surah.totalVerses} Âyet</div>
          </div>
        </button>
        <button class="mark-read-btn ${isRead ? "checked" : ""}" type="button" title="${isRead ? "Okundu işaretini kaldır" : "Okundu olarak işaretle"}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          <span>${isRead ? "Okundu" : "Okundu İşaretle"}</span>
        </button>
      `;

      const mainBtn = row.querySelector(".surah-row-main");
      mainBtn.addEventListener("click", () => {
        openSurahReader(surah.id);
      });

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

    if (scrollToNext && nextRowElement && surahFilter === "all" && !q) {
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
    buildVerseFeed(surah, startIdx);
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
      const existingNote = state.savedNotes[vKey];
      const isLastVerse = idx === totalBlocks - 1;
      const lowerRef = formatLowerRef(surah.name, verse.verseNumber);

      slide.innerHTML = `
        <article class="verse-card">
          ${getCardDecorationSVG()}

          <!-- Top Verse Number Badge (Clickable to Jump to Any Verse) -->
          <button class="card-top-badge btn-card-jump" type="button" title="Ayete Git">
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
              <div class="verse-note-indicator ${existingNote ? "" : "hidden"}" data-note-preview="${vKey}">
                📝 Notunuz: “${existingNote ? existingNote.note.slice(0, 60) : ""}”
              </div>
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
        </article>
      `;

      // Bind top verse badge (jump modal)
      slide.querySelector(".btn-card-jump").addEventListener("click", () => {
        openJumpModal();
      });

      const noteIndicator = slide.querySelector(".verse-note-indicator");
      if (noteIndicator) {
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
            navigateTo("surahs", false);
          }
        });
      }

      fragment.appendChild(slide);
    });

    verseFeed.innerHTML = "";
    verseFeed.appendChild(fragment);

    updateReaderCounter(surah, startIdx);

    // Scroll immediately to the starting verse if resuming
    if (startIdx > 0) {
      const targetSlide = verseFeed.children[startIdx];
      if (targetSlide) {
        requestAnimationFrame(() => {
          targetSlide.scrollIntoView({ behavior: "instant", block: "start" });
          showToast(`Kaldığınız ${surah.verses[startIdx].verseNumber}. âyetten devam ediliyor`);
        });
      }
    } else {
      verseFeed.scrollTop = 0;
    }

    // Show swipe hint briefly
    swipeHint.classList.remove("fade-out");
    setTimeout(() => {
      swipeHint.classList.add("fade-out");
    }, 3200);

    // Observe active slide to persist progress automatically on swipe
    readerObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            fitSlideText(entry.target);
          }
          if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
            const idx = Number(entry.target.dataset.idx);
            if (!Number.isNaN(idx) && activeSurah) {
              const changed = idx !== activeVerseIdx;
              activeVerseIdx = idx;
              state.surahProgress[activeSurah.id] = idx;
              saveState();
              updateReaderCounter(activeSurah, idx);
              if (idx > 0) swipeHint.classList.add("fade-out");
              if (changed && isTtsPlaying) {
                speakActiveVerse();
              }
            }
          }
        });
      },
      {
        root: verseFeed,
        threshold: [0.1, 0.55]
      }
    );

    Array.from(verseFeed.children).forEach((child) => readerObserver.observe(child));
    requestAnimationFrame(() => fitVisibleVerses());
  }

  function fitSlideText(slide) {
    if (!slide) return;
    const contentBox = slide.querySelector(".verse-center-content");
    const innerBox = slide.querySelector(".verse-center-inner");
    const textEl = slide.querySelector(".verse-turkish-text");
    if (!contentBox || !innerBox || !textEl) return;

    const maxAvailable = contentBox.clientHeight;
    if (maxAvailable <= 0) return;

    let size = state.fontSize || 22;
    let lineHeight = 1.68;
    textEl.style.fontSize = `${size}px`;
    textEl.style.lineHeight = String(lineHeight);

    // Step down font size smoothly until the entire verse fits the screen height
    while (innerBox.scrollHeight > maxAvailable - 4 && size > 12.5) {
      size -= 0.5;
      if (size < 18) lineHeight = 1.52;
      if (size < 15) lineHeight = 1.42;
      textEl.style.fontSize = `${size}px`;
      textEl.style.lineHeight = String(lineHeight);
    }
  }

  function fitVisibleVerses() {
    if (!verseFeed || currentView !== "reader") return;
    const slides = verseFeed.children;
    for (let i = Math.max(0, activeVerseIdx - 2); i <= Math.min(slides.length - 1, activeVerseIdx + 2); i++) {
      fitSlideText(slides[i]);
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
      showToast("Ayet kaydedilenlerden çıkarıldı");
    } else {
      state.savedVerses[key] = {
        key,
        surahId: surah.id,
        surahName: surah.name,
        verseNumber: verse.verseNumber,
        text: verse.text,
        savedAt: Date.now()
      };
      showToast("Ayet kaydedilenlere eklendi");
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
  }

  function renderSavedVerses() {
    const items = Object.values(state.savedVerses).sort((a, b) => b.savedAt - a.savedAt);
    if (items.length === 0) {
      savedVersesContainer.innerHTML = `
        <div class="empty-state-center">
          <div class="ornate-circle-icon">
            <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
            </svg>
          </div>
          <h2 class="empty-state-title">Henüz Kaydedilen Ayet Yok</h2>
          <p class="empty-state-desc">Okuma ekranında beğendiğiniz ayetlerin sağ tarafındaki “Kaydet” butonuna dokunarak buraya ekleyebilirsiniz.</p>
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
        renderSavedVerses();
        showToast("Ayet kayıtlardan kaldırıldı");
      });

      fragment.appendChild(card);
    });

    savedVersesContainer.innerHTML = "";
    savedVersesContainer.appendChild(fragment);
  }

  // ==================== NOTES MODAL & SAVED NOTES VIEW ====================
  function openNoteModal(surah, verse, idx) {
    modalTargetVerse = { surah, verse, idx };
    const key = makeVerseKey(surah.id, verse.verseNumber);
    const existing = state.savedNotes[key];

    noteModalRef.textContent = formatLowerRef(surah.name, verse.verseNumber);
    noteModalVersePreview.textContent = `“${verse.text}”`;
    noteTextarea.value = existing ? existing.note : "";
    btnDeleteNote.classList.toggle("hidden", !existing);

    noteModal.classList.remove("hidden");
    setTimeout(() => noteTextarea.focus(), 80);
  }

  function closeNoteModal() {
    noteModal.classList.add("hidden");
    modalTargetVerse = null;
  }

  function saveCurrentNote() {
    if (!modalTargetVerse) return;
    const { surah, verse } = modalTargetVerse;
    const key = makeVerseKey(surah.id, verse.verseNumber);
    const val = noteTextarea.value.trim();

    if (!val) {
      delete state.savedNotes[key];
      showToast("Boş not kaldırıldı");
    } else {
      state.savedNotes[key] = {
        key,
        surahId: surah.id,
        surahName: surah.name,
        verseNumber: verse.verseNumber,
        text: verse.text,
        note: val,
        updatedAt: Date.now()
      };
      showToast("Notunuz kaydedildi");
    }
    saveState();
    refreshNoteUIOnCard(key);
    if (currentView === "saved-notes") renderSavedNotes();
    closeNoteModal();
  }

  function deleteCurrentNote() {
    if (!modalTargetVerse) return;
    const { surah, verse } = modalTargetVerse;
    const key = makeVerseKey(surah.id, verse.verseNumber);
    delete state.savedNotes[key];
    saveState();
    refreshNoteUIOnCard(key);
    if (currentView === "saved-notes") renderSavedNotes();
    showToast("Not silindi");
    closeNoteModal();
  }

  function refreshNoteUIOnCard(key) {
    const noteObj = state.savedNotes[key];
    const btn = verseFeed.querySelector(`[data-note-key="${key}"]`);
    if (btn) {
      btn.classList.toggle("active", !!noteObj);
    }
    const preview = verseFeed.querySelector(`[data-note-preview="${key}"]`);
    if (preview) {
      if (noteObj) {
        preview.textContent = `📝 Notunuz: “${noteObj.note.slice(0, 60)}”`;
        preview.classList.remove("hidden");
      } else {
        preview.classList.add("hidden");
      }
    }
    syncDrawerVerseState();
  }

  function renderSavedNotes() {
    const items = Object.values(state.savedNotes).sort((a, b) => b.updatedAt - a.updatedAt);
    if (items.length === 0) {
      savedNotesContainer.innerHTML = `
        <div class="empty-state-center">
          <div class="ornate-circle-icon">
            <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M12 20h9"></path>
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
            </svg>
          </div>
          <h2 class="empty-state-title">Henüz Kayıtlı Not Yok</h2>
          <p class="empty-state-desc">Ayetleri okurken sağ taraftaki “Not Al” butonuna dokunarak kendinize özel tefekkür notları oluşturabilirsiniz.</p>
        </div>
      `;
      return;
    }

    const fragment = document.createDocumentFragment();
    items.forEach((item) => {
      const card = document.createElement("div");
      card.className = "saved-verse-card";
      card.innerHTML = `
        <div class="saved-note-box"></div>
        <p class="saved-verse-text" style="font-size:14.5px; opacity:0.88;">“${item.text}”</p>
        <div class="saved-verse-ref">${formatLowerRef(item.surahName, item.verseNumber)}</div>
        <div class="saved-card-footer">
          <div style="display:flex; gap:8px;">
            <button class="card-mini-btn btn-note-open-surah" type="button">Ayete Git</button>
            <button class="card-mini-btn btn-note-edit" type="button">Düzenle</button>
          </div>
          <button class="card-mini-btn danger btn-note-remove" type="button">Sil</button>
        </div>
      `;
      card.querySelector(".saved-note-box").textContent = item.note;

      card.querySelector(".btn-note-open-surah").addEventListener("click", () => {
        const s = SURAHS.find((x) => x.id === item.surahId);
        if (s) {
          const vIdx = s.verses.findIndex((v) => v.verseNumber === item.verseNumber);
          openSurahReader(s.id, vIdx >= 0 ? vIdx : 0);
        }
      });

      card.querySelector(".btn-note-edit").addEventListener("click", () => {
        openNoteModal(
          { id: item.surahId, name: item.surahName },
          { verseNumber: item.verseNumber, text: item.text },
          0
        );
      });

      card.querySelector(".btn-note-remove").addEventListener("click", () => {
        delete state.savedNotes[item.key];
        saveState();
        renderSavedNotes();
        showToast("Not silindi");
      });

      fragment.appendChild(card);
    });

    savedNotesContainer.innerHTML = "";
    savedNotesContainer.appendChild(fragment);
  }

  // ==================== JUMP TO VERSE MODAL ====================
  function openJumpModal() {
    if (!activeSurah) return;
    jumpModalSub.textContent = `${activeSurah.name} Sûresi (${activeSurah.totalVerses} Âyet)`;
    const fragment = document.createDocumentFragment();
    activeSurah.verses.forEach((v, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `jump-num-btn${idx === activeVerseIdx ? " active" : ""}`;
      btn.textContent = v.verseNumber;
      btn.addEventListener("click", () => {
        jumpModal.classList.add("hidden");
        const target = verseFeed.children[idx];
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
      fragment.appendChild(btn);
    });
    jumpGrid.innerHTML = "";
    jumpGrid.appendChild(fragment);
    jumpModal.classList.remove("hidden");
  }

  // ==================== SOCIAL MEDIA CARD GENERATOR & SHARE ====================
  let currentShareData = null;

  function openShareModal(surah, verse) {
    currentShareData = { surah, verse };
    drawShareCardOnCanvas(surah, verse);
    shareModal.classList.remove("hidden");
  }

  function drawShareCardOnCanvas(surah, verse) {
    const ctx = shareCanvas.getContext("2d");
    const W = shareCanvas.width;   // 1080
    const H = shareCanvas.height;  // 1440
    const isDark = state.theme === "dark";

    // 1. Background Gradient
    const grad = ctx.createLinearGradient(0, 0, W, H);
    if (isDark) {
      grad.addColorStop(0, "#12241E");
      grad.addColorStop(1, "#091310");
    } else {
      grad.addColorStop(0, "#FFFDF9");
      grad.addColorStop(1, "#F2EAE0");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 2. Outer & Inner Golden Frames
    ctx.strokeStyle = isDark ? "rgba(216, 174, 100, 0.45)" : "rgba(184, 137, 61, 0.45)";
    ctx.lineWidth = 4;
    ctx.strokeRect(48, 48, W - 96, H - 96);

    ctx.strokeStyle = isDark ? "rgba(216, 174, 100, 0.2)" : "rgba(20, 83, 62, 0.15)";
    ctx.lineWidth = 2;
    ctx.strokeRect(68, 68, W - 136, H - 136);

    // 3. Subtle Geometric Star Ornaments in Corners
    ctx.save();
    ctx.strokeStyle = isDark ? "rgba(216, 174, 100, 0.22)" : "rgba(184, 137, 61, 0.25)";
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

    // 4. Top Bismillah Header
    ctx.fillStyle = isDark ? "#D8AE64" : "#B8893D";
    ctx.font = "500 30px 'Nunito', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Bismillâhirrahmânirrahîm", W / 2, 155);

    // 5. Mosque Silhouette at Bottom
    ctx.save();
    ctx.fillStyle = isDark ? "rgba(216, 174, 100, 0.08)" : "rgba(20, 83, 62, 0.075)";
    const baseY = H - 68;
    ctx.fillRect(68, baseY - 25, W - 136, 25);
    // Central dome
    ctx.beginPath();
    ctx.arc(W / 2, baseY - 25, 130, Math.PI, 0);
    ctx.fill();
    // Side domes
    ctx.beginPath();
    ctx.arc(W / 2 - 210, baseY - 25, 70, Math.PI, 0);
    ctx.arc(W / 2 + 210, baseY - 25, 70, Math.PI, 0);
    ctx.fill();
    // Twin minarets
    ctx.fillRect(W / 2 - 330, baseY - 240, 22, 215);
    ctx.beginPath();
    ctx.moveTo(W / 2 - 330, baseY - 240);
    ctx.lineTo(W / 2 - 319, baseY - 290);
    ctx.lineTo(W / 2 - 308, baseY - 240);
    ctx.fill();

    ctx.fillRect(W / 2 + 308, baseY - 240, 22, 215);
    ctx.beginPath();
    ctx.moveTo(W / 2 + 308, baseY - 240);
    ctx.lineTo(W / 2 + 319, baseY - 290);
    ctx.lineTo(W / 2 + 330, baseY - 240);
    ctx.fill();
    ctx.restore();

    // 6. Centered Verse Text with Dynamic Font Sizing
    const text = `“${verse.text}”`;
    let fontSize = 46;
    if (text.length > 450) fontSize = 30;
    else if (text.length > 280) fontSize = 36;
    else if (text.length > 160) fontSize = 42;

    const activeFontCss = FONT_MAP[state.fontFamily] || FONT_MAP.nunito;
    ctx.font = `500 ${fontSize}px ${activeFontCss}`;
    ctx.fillStyle = isDark ? "#F4EFE6" : "#1A211D";
    ctx.textAlign = "center";

    const maxWidth = W - 220;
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

    const lineHeight = fontSize * 1.55;
    const totalTextHeight = lines.length * lineHeight;
    let startY = (H - totalTextHeight) / 2 - 20;

    lines.forEach((line, i) => {
      ctx.fillText(line, W / 2, startY + i * lineHeight);
    });

    // 7. Reference Below Verse in Parentheses & Small Letters
    const refText = formatLowerRef(surah.name, verse.verseNumber);
    ctx.font = "500 28px 'Plus Jakarta Sans', sans-serif";
    ctx.fillStyle = isDark ? "#D8AE64" : "#14533E";
    ctx.fillText(refText, W / 2, startY + totalTextHeight + 45);
  }

  function getShareFormattedText() {
    if (!currentShareData) return "";
    const { surah, verse } = currentShareData;
    return `“${verse.text}”\n${formatLowerRef(surah.name, verse.verseNumber)}`;
  }

  // ==================== EVENT LISTENERS ====================
  function bindEvents() {
    btnBack.addEventListener("click", goBack);
    btnHadisBackHome.addEventListener("click", () => navigateTo("home", false));

    // Settings & Side Drawer Actions
    btnSettings.addEventListener("click", () => toggleSettings());
    btnCloseSettings.addEventListener("click", () => toggleSettings(false));
    settingsBackdrop.addEventListener("click", () => toggleSettings(false));

    // Audio / TTS Event Listeners
    if (btnTopTts) {
      btnTopTts.addEventListener("click", () => toggleSpeech());
    }
    if (btnTopSpeed) {
      const cycleRates = [0.75, 1.0, 1.25, 1.5];
      btnTopSpeed.addEventListener("click", () => {
        const curIdx = cycleRates.findIndex((r) => Math.abs(r - state.ttsRate) < 0.06);
        const nextRate = cycleRates[(curIdx + 1) % cycleRates.length];
        applyTtsRate(nextRate, true);
      });
    }
    if (drawerBtnTts) {
      drawerBtnTts.addEventListener("click", () => {
        toggleSpeech();
      });
    }
    if (btnRateDecrease) {
      btnRateDecrease.addEventListener("click", () => applyTtsRate((state.ttsRate || 1.0) - 0.1, true));
    }
    if (btnRateIncrease) {
      btnRateIncrease.addEventListener("click", () => applyTtsRate((state.ttsRate || 1.0) + 0.1, true));
    }
    if (ttsRateSlider) {
      ttsRateSlider.addEventListener("input", (e) => applyTtsRate(Number(e.target.value), false));
    }
    speedPresetBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        applyTtsRate(Number(btn.dataset.rate), true);
      });
    });
    if (chkTtsAutonext) {
      chkTtsAutonext.addEventListener("change", (e) => {
        state.ttsAutoNext = e.target.checked;
        saveState();
      });
    }
    if (ttsVoiceSelect) {
      ttsVoiceSelect.addEventListener("change", (e) => {
        state.ttsVoiceURI = e.target.value;
        state.ttsVoiceUserPicked = true;
        saveState();
        if (isTtsPlaying) {
          speakSentenceAt(ttsCurrentSentenceIdx);
        }
      });
    }

    drawerBtnShare.addEventListener("click", () => {
      if (currentView === "reader" && activeSurah && activeSurah.verses[activeVerseIdx]) {
        toggleSettings(false);
        openShareModal(activeSurah, activeSurah.verses[activeVerseIdx]);
      }
    });

    drawerBtnSave.addEventListener("click", () => {
      if (currentView === "reader" && activeSurah && activeSurah.verses[activeVerseIdx]) {
        toggleSaveVerse(activeSurah, activeSurah.verses[activeVerseIdx], null);
      }
    });

    drawerBtnNote.addEventListener("click", () => {
      if (currentView === "reader" && activeSurah && activeSurah.verses[activeVerseIdx]) {
        toggleSettings(false);
        openNoteModal(activeSurah, activeSurah.verses[activeVerseIdx], activeVerseIdx);
      }
    });

    btnThemeLight.addEventListener("click", () => applyTheme("light"));
    btnThemeDark.addEventListener("click", () => applyTheme("dark"));

    fontFamilyBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        applyFontFamily(btn.dataset.font);
      });
    });

    btnFontDecrease.addEventListener("click", () => applyFontSize(state.fontSize - 2));
    btnFontIncrease.addEventListener("click", () => applyFontSize(state.fontSize + 2));
    fontSizeSlider.addEventListener("input", (e) => applyFontSize(Number(e.target.value)));

    // Home Menu Buttons
    btnGoSurahs.addEventListener("click", () => navigateTo("surahs"));
    menuTurkceKuran.addEventListener("click", () => navigateTo("surahs"));
    menuHadis.addEventListener("click", () => navigateTo("hadis"));
    menuSavedVerses.addEventListener("click", () => navigateTo("saved-verses"));
    menuSavedNotes.addEventListener("click", () => navigateTo("saved-notes"));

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
    btnCloseJumpModal.addEventListener("click", () => jumpModal.classList.add("hidden"));
    jumpModal.addEventListener("click", (e) => {
      if (e.target === jumpModal) jumpModal.classList.add("hidden");
    });

    // Note Modal
    btnCloseNoteModal.addEventListener("click", closeNoteModal);
    btnSaveNote.addEventListener("click", saveCurrentNote);
    btnDeleteNote.addEventListener("click", deleteCurrentNote);
    noteModal.addEventListener("click", (e) => {
      if (e.target === noteModal) closeNoteModal();
    });

    // Share Modal
    btnCloseShareModal.addEventListener("click", () => shareModal.classList.add("hidden"));
    shareModal.addEventListener("click", (e) => {
      if (e.target === shareModal) shareModal.classList.add("hidden");
    });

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
      link.download = `ayet-karti-${currentShareData.surah.id}-${currentShareData.verse.verseNumber}.png`;
      link.href = dataUrl;
      link.click();
      showToast("Ayet kartı görseli indirildi");
    });

    btnNativeShare.addEventListener("click", async () => {
      if (!currentShareData) return;
      const text = getShareFormattedText();
      if (window.AndroidNative && typeof window.AndroidNative.shareCardImage === "function") {
        try {
          window.AndroidNative.shareCardImage(shareCanvas.toDataURL("image/png"), text);
          return;
        } catch (e) {}
      }
      try {
        const blob = await new Promise((res) => shareCanvas.toBlob(res, "image/png"));
        const file = new File([blob], "ayet-karti.png", { type: "image/png" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: "Rehberim: Kur'an — Ayet Kartı",
            text,
            files: [file]
          });
          return;
        }
        if (navigator.share) {
          await navigator.share({
            title: "Rehberim: Kur'an — Ayet Kartı",
            text
          });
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
      try {
        await navigator.clipboard.writeText(text);
        showToast("Ayet metni panoya kopyalandı");
      } catch (e) {
        showToast("Kopyalandı");
      }
    });

    function scrollToVerseIndex(idx) {
      if (!activeSurah || !verseFeed) return;
      const clamped = Math.max(0, Math.min(verseFeed.children.length - 1, idx));
      const targetSlide = verseFeed.children[clamped];
      if (targetSlide) {
        targetSlide.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }

    // Keyboard support for vertical reader
    window.addEventListener("keydown", (e) => {
      if (currentView !== "reader" || !activeSurah) return;
      if (!noteModal.classList.contains("hidden") || !shareModal.classList.contains("hidden") || !jumpModal.classList.contains("hidden")) return;

      if (e.key === "ArrowDown" || e.key === "PageDown") {
        e.preventDefault();
        scrollToVerseIndex(activeVerseIdx + 1);
      } else if (e.key === "ArrowUp" || e.key === "PageUp") {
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
        requestAnimationFrame(() => fitVisibleVerses());
      }
    });
  }

  function applyAdminLocalOverrides() {
    try {
      const ovRaw = localStorage.getItem("rehberim_kuran_admin_overrides_v1");
      if (!ovRaw || !Array.isArray(SURAHS) || SURAHS.length === 0) return;
      const ovMap = JSON.parse(ovRaw);
      if (!ovMap || typeof ovMap !== "object") return;
      SURAHS = SURAHS.map((s) => (ovMap[s.id] ? ovMap[s.id] : s));
    } catch (e) {}
  }

  // Initialize App
  function init() {
    loadState();
    applyTheme(state.theme);
    applyFontFamily(state.fontFamily);
    applyFontSize(state.fontSize);
    applyTtsRate(state.ttsRate || 1.0, false);
    if (chkTtsAutonext) {
      chkTtsAutonext.checked = state.ttsAutoNext !== false;
    }
    bindEvents();
    if (!SURAHS || SURAHS.length === 0) {
      fetch("quran_data.json?v=13")
        .then((res) => res.json())
        .then((data) => {
          if (Array.isArray(data) && data.length > 0) {
            window.QURAN_DATA = data;
            SURAHS = data;
            applyAdminLocalOverrides();
            renderHomeStats();
            if (currentView === "surahs") renderSurahList(true);
          }
        })
        .catch((err) => console.error("Veri yüklenemedi:", err));
    } else {
      applyAdminLocalOverrides();
      renderHomeStats();
    }
  }

  init();
})();

