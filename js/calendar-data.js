(function () {
  "use strict";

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

  window.RK_CALENDAR_DATA = {
    HIJRI_MONTHS_TR,
    TR_MONTHS_SHORT,
    TR_MONTHS_FULL,
    TR_WEEKDAYS,
    RELIGIOUS_DAYS_DATA,
    parseLocalIsoDate,
    getDayDiffFromToday,
    getTodayHijriString,
    getNextUpcomingReligiousDay
  };
})();
