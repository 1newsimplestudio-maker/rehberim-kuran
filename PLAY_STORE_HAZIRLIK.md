# Rehber Kur'an — Google Play Store Hazırlık Rehberi

Bu dosya Google Play Console mağaza girişi ve Veri Güvenliği (Data Safety) formunu hızlı ve eksiksiz doldurmak için hazırlanmıştır.

---

## 1. Uygulama Adı (Maks. 30 Karakter)

```text
Rehber Kur'an: Meal & Hadis
```
*(27 karakter — limit içinde)*

Alternatif kısa seçenek (13 karakter):
```text
Rehber Kur'an
```

---

## 2. Kısa Açıklama (Maks. 80 Karakter)

```text
Türkçe Kur'an & Hadis — Okuduğunu Anla. Reklamsız, sade ve internetsiz okuma.
```
*(77 karakter — limit içinde)*

---

## 3. Uzun Açıklama (Play Store Mağaza Metni)

```text
Rehber Kur'an, Kur'an-ı Kerim'in Türkçe meâlini ve seçkin Hadis-i Şerifleri göz yormayan, sade, reklamsız ve huzurlu bir ortamda okuyup tefekkür edebilmeniz için tasarlandı.

Üyelik yok, reklam yok, dikkat dağıtan karmaşık menüler yok. Uygulamayı açtığınız anda doğrudan okumaya ve anlamaya odaklanabilirsiniz.

ÖNE ÇIKAN ÖZELLİKLER:

• Türkçe Kur'an-ı Kerim Meâli (114 Sûre):
  Diyanet İşleri Başkanlığı meâliyle tüm sûre ve âyetleri ister tek tek kaydırarak (Kart Modu), ister akıcı kitap düzeninde (Liste Modu) okuyun.

• 1.372 Sahih ve Güvenilir Hadis-i Şerif:
  Diyanet İşleri Başkanlığı'nın Hadislerle İslâm ve hadis seçkilerinden derlenen hadisleri, râvî ve kaynak künyeleriyle birlikte inceleyin.

• Konular & Tefekkür:
  Huzur & Daralma, Sabır & Metanet, Şükür & Nimet, Umut & Tevekkül, Dua & Yakınlık, Aile & Anne-Baba, Rızık & Bereket, Merhamet & Af, Güzel Ahlâk ve Tevbe & Yenilenme başlıkları altında seçilmiş âyet ve hadislere tek dokunuşla ulaşın.

• Güçlü Türkçe Arama:
  Şapkalı veya şapkasız harf fark etmeksizin (ör. "sabir" / "sabır", "sukur" / "şükür", "2:255") hem âyetlerde hem hadislerde anında arama yapın.

• Yumuşak Günlük Okuma Hedefi:
  Baskı oluşturmayan günlük âyet hedefi (5, 10, 20, 30 âyet veya gizli) ile kendi hızınızda düzenli bir okuma alışkanlığı kazanın.

• Kaydetme, Kişisel Notlar ve Şık Paylaşım Kartları:
  Kalbinize dokunan âyet ve hadisleri kaydedin, kişisel tefekkür notları alın; 3 farklı tema (Zümrüt, Parşömen, Gece) ve 3 formatta (Kare, Kart, Hikâye) estetik paylaşım görselleri oluşturun.

• %100 İnternetsiz Çalışma, Tam Gizlilik ve İsteğe Bağlı Bulut Yedekleme:
  Tüm sûreler, âyetler, hadisler ve notlarınız giriş yapmadan internetsiz çalışır. Verileriniz yalnızca kendi cihazınızda saklanır; dilerseniz JSON olarak cihazınıza yedekleyebilir veya isteğe bağlı Google ile Giriş yaparak yalnızca kendi Google Drive'ınızdaki gizli uygulama klasöründe senkronize edebilirsiniz.

• Göz Yormayan Tasarım:
  Karanlık ve Aydınlık tema, 3 farklı okuma yazı tipi (Yumuşak, Yuvarlak, Kitap) ve ayarlanabilir metin boyutuyla uzun süreli okumaya uygundur.
```

---

## 4. Gizlilik Politikası URL'si

Google Play Console → **Uygulama içeriği (App content) → Gizlilik politikası** alanına yapıştırılacak bağlantı:

```text
https://rehberkuran.pages.dev/privacy.html
```

---

## 5. Google Play Console — Veri Güvenliği (Data Safety) Formu Rehberi

Rehber Kur'an hiçbir kişisel veri toplamaz, kullanıcı hesabı istemez ve verileri sunucuya göndermez. Play Console'daki **Veri Güvenliği** adımlarını şu şekilde işaretleyin:

| Play Console Sorusu | Seçilecek Yanıt | Açıklama |
|---|---|---|
| Uygulamanız geliştirici sunucularına kullanıcı verisi topluyor veya paylaşıyor mu? | **Hayır** | Veriler yerel depolamada (`localStorage`) tutulur; isteğe bağlı Google ile Giriş kullanılırsa yedekleme yalnızca kullanıcının kendi Google Drive `appDataFolder` alanına doğrudan yapılır, geliştirici sunucusuna gönderilmez. |
| Uygulamanızda giriş/üyelik zorunlu mu? | **Hayır** | Giriş tamamen isteğe bağlıdır; tüm uygulama misafir olarak eksiksiz kullanılabilir. |
| Uygulamanızda reklam (Ads) bulunuyor mu? | **Hayır** | Uygulama tamamen reklamsızdır. |
| Uygulamanız konum, kişi listesi, fotoğraf, mikrofon veya cihaz kimliği topluyor mu? | **Hayır** | Bu izinlerin hiçbiri istenmez veya toplanmaz. |
| Kullanıcı verileri üçüncü taraflarla paylaşılıyor mu? | **Hayır** | Herhangi bir üçüncü taraf reklam veya analitik SDK'sı yoktur. |

---

## 6. Önerilen Play Store Kategori & Etiketler

- **Kategori:** Kitaplar ve Referans (Books & Reference)
- **İçerik Derecelendirmesi:** Herkes (PEGI 3 / Everyone)
- **Hedef Kitle:** Tüm yaş grupları (13+ veya tüm yaşlar; kişisel veri toplanmadığı için çocuk güvenliğiyle tam uyumlu)
