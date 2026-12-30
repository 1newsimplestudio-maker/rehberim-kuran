(function () {
  "use strict";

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
        const totalCount = Math.max(count, Math.floor(Number(entry.totalCount) || 0));
        const updatedAt = typeof entry.updatedAt === "number" && entry.updatedAt > 0 ? entry.updatedAt : 0;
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
    const sumCurrent = Object.values(out.items).reduce((acc, it) => acc + Math.max(it.count || 0, it.totalCount || 0), 0);
    if (out.lifetimeTotal < sumCurrent) out.lifetimeTotal = sumCurrent;
    const sumRounds = Object.values(out.items).reduce((acc, it) => acc + (it.rounds || 0), 0);
    if (out.completedRounds < sumRounds) out.completedRounds = sumRounds;
    return out;
  }

  window.RK_ZIKIR_DATA = {
    ZIKIR_LIST,
    TESBIHAT_STEPS,
    playZikirBeadSound,
    normalizeZikirState
  };
})();
