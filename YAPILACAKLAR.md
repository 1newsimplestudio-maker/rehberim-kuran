# Rehberim: Kur'an — Yapılacaklar ve Yayın İş Akışı

> **Güncel Sürüm:** `v32` • Canlı: `https://rehberkuran.pages.dev/` (`main` dalına her push otomatik yayınlanır)

---

## Tamamlanan Geliştirmeler (v16 – v32)
- [x] Sağ açılır menünün yeniden tasarlanması, sesli okuma özelliğinin kaldırılması
- [x] Sûre listesi ve üst bar mobil uyumsuzluklarının giderilmesi
- [x] `version.json` otomatik önbellek (cache) kırıcı + menüde "Güncellemeyi Kontrol Et" butonu
- [x] Ana sayfa karşılama kartının daraltılması ve "Kaldığın Yerden Devam Et" kartının yenilenmesi
- [x] 2 saniyelik logo açılış animasyonu ve yumuşak site açılış efekti
- [x] Uzun âyetlerde sağ panel punto boyutuna sıkı kilit (`enforceVerseFontConsistency`) ve mobil metin büyütme engeli
- [x] Tüm Kur'an içinde Türkçe akıllı "Âyet / Kelime Arama" özelliği ve doğrudan sûre:âyet referans araması (`v21`)
- [x] Okuma sırasında "Ekran Açık Kalsın" (Wake Lock) & Ayet Paylaşım Kartı için Zümrüt/Parşömen/Gece temaları ve Kare (1:1) / Kart (3:4) / Dikey (9:16) boyutları (`v22`)
- [x] Paylaşım kartının altına vektörel marka logo mührünün eklenmesi (`v23`), açık panellerin telefon geri tuşuyla kapanması & "Türkçe Hadis" başlığı (`v24`)
- [x] Ana sayfa kartına sade günlük okunan âyet ve seri ("Bugün X âyet okudun") motivasyon göstergesi (`v25`)
- [x] Cloudflare Pages (`rehberkuran.pages.dev`) yayınının GitHub `main` dalına bağlanması
- [x] Diyanet Meâli PDF ile 114 sûrenin ve 5.796 âyet kartının tamamının (%100) doğrulanması (`v26–v28`)
- [x] Sûre açılışında kaydırma konumlandırma & `IntersectionObserver` yarış durumunun giderilmesi (`v29`)
- [x] Yönetici panelinin ve gereksiz PDF karşılaştırma dosyasının projeden tamamen kaldırılması (`v30`)
- [x] Not önizleme HTML güvenliği, boş ekran yönlendirme metinleri, panoya kopyalama yedeklemesi ve repo temizliği (`v31`)
- [x] Ana sayfa altına Android & iPhone uygulama kurulum kartı, adım adım kurulum rehberi modalı ve çevrimdışı PWA / Service Worker (`sw.js`) desteği (`v32`)

---

## Sıradaki Yapılacaklar (Öncelik Sırasıyla)

### 1. Hadis Modülü Kararı ve Hazırlığı
- [ ] Şu an "Yakında Sizlerle" ekranı gösteren **Türkçe Hadis** menüsünün v1.0'da mı açılacağına yoksa sonraki sürüme mi bırakılacağına karar verilmesi.
- [ ] Doğrulanmış hadis veri yapısının (`hadis_data.json`) ve okuma arayüzünün hazırlanması.

### 2. iPhone (iOS) ve Web İçin Çevrimdışı PWA Desteği *(Tamamlandı — v32)*
- [x] Ana sayfa altına şık Android & iPhone uygulama butonları + adım adım kurulum rehberi kartı ve Android tek tıkla kurulum (`beforeinstallprompt`) eklendi.
- [x] Çevrimdışı okuma destekli **Service Worker (`sw.js`)** ve gelişmiş `manifest.json` kuruldu.

### 3. Mobil Uygulama / Google Play Store Yayını *(Tüm Web/PWA Geliştirmeleri Tamamlandıktan Sonra)*
- [ ] Web/PWA özellikleri tamamen olgunlaştıktan sonra temiz Android paketinin (WebView + `WebViewAssetLoader` + lokal veri koruması + uzaktan içerik güncelleme) sıfırdan oluşturulması.
- [ ] Play Console için mağaza ekran görüntüleri, açıklama metni, gizlilik politikası ve Veri Güvenliği formunun hazırlanması.

### 4. Lansman Sonrası Değerlendirme *(İsteğe Bağlı / Proje İlgisine Göre)*
- [ ] Kullanım ilgisinin gözlemlenmesi, özel alan adı (`.com`) bağlanması ve talebe göre App Store (iOS) yayın kararının değerlendirilmesi.
