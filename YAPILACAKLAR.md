# Rehberim: Kur'an — Yapılacaklar ve Yayın İş Akışı

> **Güncel Sürüm:** `v42` • Canlı: `https://rehberkuran.pages.dev/` (`main` dalına her push otomatik yayınlanır)

---

## Tamamlanan Geliştirmeler (v16 – v42)
- [x] Sağ açılır menü, mobil üst bar, `version.json` otomatik önbellek kırıcı, splash açılış animasyonu, punto kilidi (`v16–v20`)
- [x] Tüm Kur'an içinde Türkçe akıllı arama, Wake Lock, paylaşım kartı temaları/boyutları, geri tuşu yönetimi ve günlük okuma serisi (`v21–v25`)
- [x] Diyanet Meâli PDF ile 114 sûre / 5.796 âyet kartının %100 doğrulanması, kaydırma düzeltmesi, yönetici paneli & Android klasörü temizliği (`v26–v31`)
- [x] Android & iPhone kurulum kartı, kurulum rehberi modalı, Chrome Richer Install UI önizleme görselleri ve çevrimdışı Service Worker (`v32–v35`)
- [x] Cloudflare Pages Functions + KV + `cron-job.org` ile sabah 09:00 & akşam 21:00 günlük âyet Web Push bildirimleri ve izin kartı (`v36–v40`)
- [x] Kısa uygulama adı (`Kur'an Meali`), yeni **Açık Mushaf & Altın Hilal** logosu, devam kartı kısaltması (`v38–v41`)
- [x] Ana menüye **Arapça Kur'an** kartı ve *"Çok Yakında Sizlerle"* karşılama ekranı eklendi (`v42`)

---

## Sıradaki Yapılacaklar (Öncelik Sırasıyla)

### 1. Arapça Kur'an Modülü
- [ ] Orijinal Arapça Kur'an metni veri yapısının ve hat/okuma arayüzünün hazırlanması.

### 2. Türkçe Hadis Modülü
- [ ] Doğrulanmış hadis veri yapısının (`hadis_data.json`) ve okuma arayüzünün hazırlanması.

### 3. Çoklu Dil Desteği (Birden Fazla Dil Seçeneği)
- [ ] Uygulama arayüzü ve meal içerikleri için birden fazla dil seçeneği (ör. Türkçe, İngilizce, Almanca vb.) altyapısının ve Ayarlar sayfasında dil seçicisinin eklenmesi.

### 4. Android Açılış Ekranı (Çift Logo) İyileştirmesi *(Değerlendirme Aşamasında)*
- [ ] Yüklü uygulamada Android sistem açılış ekranı ile kendi splash ekranımızın tek parça akıcı geçişe dönüştürülmesi.

### 5. Google Play Store Yayını *(Tüm Web/PWA Geliştirmeleri Tamamlandıktan Sonra)*
- [ ] Temiz Android paketinin (`WebViewAssetLoader` + lokal veri koruması) hazırlanması, mağaza görselleri ve gizlilik politikası.

### 6. Lansman Sonrası *(İsteğe Bağlı)*
- [ ] Kullanım ilgisine göre özel alan adı (`.com`) bağlanması ve App Store (iOS) değerlendirmesi.
