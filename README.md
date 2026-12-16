# Şoför Sıra Takip

Şoförlerin görev sırasını (1 → 2 → 3 → 1 …) tutan, izin/rapor takibi yapan, geçmiş ve
rapor üreten web uygulaması. **Tamamen GitHub üzerinde çalışır:** ayrı bir sunucu,
veritabanı ya da barındırma ücreti yoktur.

- Herkes tek adresten izler: `https://<kullanıcı>.github.io/<depo>/`
- **Yöneticiler** (en fazla 3) bilgi girer; **izleyiciler** (en fazla 7) yalnızca görür.
- Bütün ekranlar birkaç saniye içinde kendiliğinden eşitlenir.

## Nasıl çalışır?

| Parça | Nerede |
|---|---|
| Uygulama (HTML/JS) | GitHub Pages; `main` dalından otomatik derlenir |
| Kod | Bu depo (herkese açık olabilir) |
| Kayıtlar (şoförler, sıra, görevler, izinler, işlem geçmişi) | **Ayrı, özel** `<depo>-veri` deposunun `veri` dalında JSON dosyaları (ör. `Celal84/Liste-veri`). Her işlem bir commit'tir; GitHub'da tam geçmişi görünür. |
| Kullanıcılar | `public/auth.json`: kullanıcı başına şifreyle **şifrelenmiş** kayıt. Dosyada açık kullanıcı adı, şifre ya da anahtar bulunmaz. |
| GitHub'a erişim | İki ince ayarlı erişim anahtarı (okuma / yazma). Anahtarlar yalnızca şifreli olarak saklanır; izleyicilerin kaydında yazma anahtarı hiç yoktur. |

**Aynı anda işlem güvenliği:** Her kayıt, kayıt deposundaki `veri` dalının son hâline göre hazırlanır ve dal
yalnızca "ileri sarma" ile güncellenir. Arada başka biri yazdıysa işlem yeni hâle göre
yeniden denenir. İki yönetici aynı anda "Görev Ver"e basarsa yalnızca biri kaydedilir;
diğerine "Sıra değişti" uyarısı çıkar ve ekranı güncellenir.

**Saat dilimi:** Tüm tarih/saatler Europe/Istanbul'a göre gösterilir ve hesaplanır.

## Kurulum (bir kez)

1. **Bu değişikliği `main` dalına alın** (pull request'i birleştirin).
2. **GitHub Pages'i açın:** depo → *Settings* → *Pages* → *Source*: **GitHub Actions**.
   Kod deposu herkese açık ya da özel olabilir; site adresi her durumda herkese açıktır
   (giriş şifreyle korunur).
3. **Özel kayıt deposunu oluşturun:** adı kod deposunun adı + `-veri` olmalı
   (ör. `Liste-veri`), görünürlüğü **Private**, *Add a README file* işaretli.
   Başka bir ad kullanacaksanız Pages iş akışına `VITE_DATA_REPO: sahip/ad` ekleyin.
4. **İki erişim anahtarı oluşturun:** <https://github.com/settings/personal-access-tokens/new>
   - *Resource owner*: deponun sahibi
   - *Repository access*: **Only select repositories** → kod deposu **ve** kayıt deposu (ikisi birden)
   - Okuma anahtarı → *Permissions* → *Contents*: **Read-only**
   - Yazma anahtarı → *Permissions* → *Contents*: **Read and write**
   - Geçerlilik süresini ihtiyacınıza göre seçin (ör. 1 yıl). Süre dolunca *Ayarlar → GitHub Erişim Anahtarları*'ndan yenilersiniz.
   - Anahtarları kimseyle paylaşmayın; yalnızca uygulamanın kurulum ekranına girin.
5. **Siteyi açın** (`https://<kullanıcı>.github.io/<depo>/`). İlk açılışta **kurulum ekranı**
   gelir: iki anahtarı, kendi yönetici kullanıcı adınızı/şifrenizi ve isterseniz şoför
   listesini girin. Kurulum kayıt deposunda `veri` dalını, kod deposunda `public/auth.json`
   dosyasını oluşturur.
6. Site 1–2 dakika içinde yeniden yayınlanır; sonra *Ayarlar → Kullanıcılar*'dan diğer
   yöneticileri ve izleyicileri ekleyin ve her birine kullanıcı adı ile şifresini iletin.

## Kullanım

- **Ana Ekran:** büyük "Sıradaki Şoför" kartı, sıra listesi, son görevler.
  "Görev Ver" görevi kaydeder ve sırayı bir sonraki uygun şoföre geçirir.
  "Sırayı Değiştir" nedenli olarak sırayı başka şoföre verir.
- **Şoförler:** ekleme, düzenleme, pasifleştirme (silme yok), sıralama. Yeni şoför sıranın sonuna eklenir.
- **İzinler:** izin/rapor tarih aralığıyla girilir. İzinli şoför o günlerde sıradan otomatik
  çıkar; izin bitince eski yerine döner. Çakışan izin kabul edilmez; izin iptal edilebilir.
- **Geçmiş:** görevler silinmez, yalnızca nedenle "iptal" işaretlenir. İşlem kaydı kim/ne zaman/neden bilgisini tutar.
- **Raporlar:** tarih/şoför filtreli özet; CSV (Excel uyumlu) ve PDF indirme.
- **Ayarlar:** şifre değiştirme, kullanıcı yönetimi, anahtar yenileme.
- **Şoför panosu** (`…/#/pano`): **giriş gerektirmez**; şoförler yalnızca okur. Sıradaki
  şoförü, sırayı, kimin izinde olduğunu (dönüş tarihiyle) ve son görevleri gösterir,
  ~15 sn'de bir kendiliğinden yenilenir. Herkese açık olduğu için telefon, sicil no, görev
  notu, görevi veren kişi ve **izin/rapor ayrımı** panoda yer almaz. Pano verisi kod
  deposunun `pano` dalında durur; bir yönetici kayıt girdiğinde kendiliğinden güncellenir.

## Bilinmesi gerekenler

- **Eşitlenme anlık değil, ~5 saniyedir.** Ekranlar GitHub'ı birkaç saniyede bir yoklar.
  Değişiklik olmayan yoklamalar GitHub'ın saatlik istek sınırından düşmez.
- **Kullanıcı değişiklikleri 1–2 dakikada etkinleşir:** kullanıcı ekleme/kaldırma ve şifre
  değişikliği sitenin yeniden yayınlanmasını gerektirir.
- **Kayıtlar yalnızca özel depoda durur.** Kod deposu herkese açık olsa da şoför bilgileri,
  izin/rapor kayıtları ve görev geçmişi orada bulunmaz; onları yalnızca anahtarı olanlar
  (yani uygulamaya giriş yapanlar) okuyabilir.
- **Güvenlik şifre gücüne bağlıdır.** `auth.json` herkese açık bir adreste durur; içindeki
  kayıtlar güçlü bir anahtar türetme (PBKDF2, 600.000 tur) ile şifrelenmiştir, ama kısa
  şifreler yine de tahmin edilebilir. Uygulama şifre uzunluğu için sınır koymaz; kısa
  şifre seçmek, anahtarların ele geçirilme riskini artırır.
- **Birinin erişimini kesin olarak kesmek:** kullanıcıyı kaldırmak açık oturumunu en geç bir
  dakikada kapatır. Kişinin anahtarları başka bir yere kopyalamış olma ihtimaline karşı
  ardından *Ayarlar → GitHub Erişim Anahtarları*'ndan yeni anahtar girin ve eskilerini
  GitHub'da silin. Diğer kullanıcıların şifreleri değişmez.
- Şifresini unutan kullanıcıya bir yönetici yeni şifre belirler (*Ayarlar → Düzenle*).
  Tek yönetici şifresini unutursa kurtarma yolu yoktur; bu yüzden en az iki yönetici önerilir.

## Geliştirme

```bash
npm install
npm test            # birim testleri (sahte GitHub API'siyle)
npm run typecheck
npm run build
npm run dev:fake    # GitHub'a bağlanmadan yerel deneme: http://localhost:4010
                    # kurulumda anahtar olarak "oku-anahtari" ve "yaz-anahtari" yazın
npm run e2e         # gerçek tarayıcıyla uçtan uca deneme (Playwright gerekir)
```

Yapı:

```
src/domain/    sıra ve izin kuralları, veri modeli, rapor hesapları
src/github/    GitHub API istemcisi ve "dal = veritabanı" katmanı (GitStore)
src/data/      iş işlemleri (service.ts), kullanıcı/şifreleme (auth.ts), oturum
src/pages/     ekranlar
src/reports/   CSV ve PDF üretimi (PDF'te Türkçe karakterler için gömülü DejaVu fontu)
tools/         sahte GitHub API'si ve yerel deneme sunucusu
e2e/           uçtan uca tarayıcı denemesi
```
