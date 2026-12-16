# Şoför Sıra Takip

Şoförlerin sırayla göreve gitmesini yöneten web uygulaması. Sıranın kimde olduğu herkesçe görülür,
her görev kaydedilir, izinli/raporlu şoförler sıradan otomatik çıkar ve süre bitince yerine döner.

- **Yönetici** bilgi girer (görev verir, şoför/izin/kullanıcı yönetir).
- **İzleyici** yalnızca görür.
- Bir yönetici kayıt girdiğinde açık olan **tüm ekranlar anında güncellenir**.

## Mimari

| Katman | Teknoloji |
|---|---|
| API | Node.js 22, Express 5, TypeScript (strict), Prisma, zod, JWT |
| Veritabanı | Geliştirme: SQLite · Prodüksiyon: PostgreSQL |
| Arayüz | React 19, Vite, Tailwind CSS, React Query, Zustand |
| Canlı eşitleme | Server-Sent Events (`/api/events`) + 30 sn'de bir yoklama (yedek) |
| Raporlar | CSV (Excel uyumlu) ve PDF (gömülü DejaVu Sans, Türkçe karakter) |

```
backend/
  prisma/              schema.prisma (SQLite), migrations/, seed.ts
  prisma/postgres/     üretilmiş PostgreSQL şeması ve migration'ları
  src/routes → controllers → services → repositories
  src/domain/          rotasyon ve izin kuralları (saf fonksiyonlar)
  src/reports/         CSV ve PDF üretimi
  tests/               birim + entegrasyon testleri
frontend/
  src/pages/           Ana Ekran, Şoförler, İzinler, Geçmiş, Raporlar, Ayarlar
  src/hooks/           React Query sorguları, canlı eşitleme
docker-compose.yml     PostgreSQL + API + web
```

Arayüz tamamen statiktir; GitHub Pages'te barındırılabilir. **API ve veritabanı ayrı bir sunucuda
çalışmalıdır** (GitHub Pages sunucu kodu çalıştırmaz).

## İş kuralları

- **Sıra** `Driver.orderIndex` (halkadaki kalıcı konum) ve tek satırlık `RotationState` (işaretçi) ile tutulur.
  Sıradaki şoför, işaretçiden itibaren halkadaki ilk *aktif ve bugün izinli olmayan* şofördür.
- **İzin/rapor** `orderIndex`'i değiştirmez; bu yüzden süre bitince şoför kendiliğinden eski konumundadır.
  Zamanlanmış iş yoktur, hesap her okumada yapılır.
- İzinliyken atlanan şoförün o turdaki hakkı yanar; telafi görevi verilmez.
- **Görev Ver** tek transaction'dır: önce rotasyon satırı kilitlenir, sonra sıra okunur. İstek, ekranda görünen
  şoförü (`expectedDriverId`) taşır; iki kişi aynı anda basarsa ikincisi `409 ROTATION_CHANGED` alır.
- Görev kayıtları **silinemez**, yalnızca nedeni yazılarak iptal edilir. İptal sırayı geri almaz.
- Manuel müdahaleler (sırayı değiştirme, sıralamayı yeniden dizme) neden ister ve işlem kayıtlarına yazılır.
- Anlık zamanlar veritabanında UTC saklanır, her yerde **Europe/Istanbul** ile gösterilir. İzin tarihleri
  İstanbul takvim günü (`YYYY-AA-GG`) olarak tutulur; başlangıç ve bitiş günleri dahildir.
- En fazla 3 aktif yönetici ve 7 aktif izleyici (`MAX_ADMINS`, `MAX_VIEWERS` ile değiştirilebilir).

## Yerel geliştirme

Gereksinim: Node.js 22+

```bash
npm install
cp backend/.env.example backend/.env        # ADMIN_PASSWORD değerini değiştirin

npm run db:migrate -w backend                # SQLite veritabanını oluşturur
npm run db:seed -w backend                   # ilk yönetici (+ SEED_DRIVERS)

npm run dev:backend                          # http://localhost:4000/api
npm run dev:frontend                         # http://localhost:5173  (/api isteklerini 4000'e iletir)
```

`backend/.env` içindeki `ADMIN_USERNAME` / `ADMIN_PASSWORD` ile giriş yapın. Diğer kullanıcıları
**Ayarlar → Kullanıcılar** bölümünden ekleyin.

## Testler

```bash
npm test                                     # backend (SQLite) + frontend
npm run typecheck

# Aynı testleri PostgreSQL üzerinde çalıştırmak için:
TEST_DATABASE_URL=postgresql://kullanici:sifre@localhost:5432/sofor_test npm run test:pg -w backend
```

- `backend/tests/unit` — rotasyon, izin ve saat dilimi kuralları
- `backend/tests/integration` — Supertest ile kimlik/yetki, görev verme (eşzamanlılık dahil), izin, rapor, CSV/PDF

## Docker ile çalıştırma (PostgreSQL + API + web)

```bash
cp .env.example .env        # POSTGRES_PASSWORD, JWT_SECRET, ADMIN_PASSWORD değerlerini değiştirin
docker compose up -d --build
```

Arayüz `http://localhost:8080` adresinde açılır. İlk açılışta migration'lar uygulanır ve (hiç kullanıcı yoksa)
`ADMIN_*` değerleriyle yönetici oluşturulur. Veriler `pgdata` biriminde kalıcıdır.

## GitHub Pages'te yayınlama

1. API'yi herkese açık bir sunucuda çalıştırın (ör. yukarıdaki Docker kurulumu) ve HTTPS adresini not edin.
   GitHub Pages HTTPS olduğu için API de **HTTPS** olmalıdır.
2. API tarafında `CORS_ORIGIN` değerini Pages adresinizin kökü yapın: `https://<kullanici>.github.io`
3. Depoda **Settings → Pages → Source: GitHub Actions** seçin.
4. **Settings → Secrets and variables → Actions → Variables** altında `API_URL` değişkenini API adresi olarak tanımlayın.
5. `main` dalına gönderilen her değişiklikte `.github/workflows/pages.yml` arayüzü yayınlar:
   `https://<kullanici>.github.io/<depo>/`

`API_URL` tanımlanmazsa kullanıcılar adresi giriş ekranındaki **Sunucu ayarı** bağlantısından elle girebilir.

## Veritabanı şemasını değiştirme

`backend/prisma/schema.prisma` tek kaynaktır (SQLite). Değişiklikten sonra:

```bash
cd backend
npm run db:migrate:dev -- --name degisiklik_adi      # SQLite migration'ı
npm run pg:schema                                     # PostgreSQL şemasını yeniden üretir
npx prisma migrate diff \
  --from-migrations prisma/postgres/migrations \
  --to-schema-datamodel prisma/postgres/schema.prisma \
  --shadow-database-url "$SHADOW_DATABASE_URL" --script   # PostgreSQL migration SQL'i
```

Çıkan SQL'i `prisma/postgres/migrations/<tarih>_<ad>/migration.sql` olarak kaydedin.

## Ortam değişkenleri

| Değişken | Zorunlu | Varsayılan | Açıklama |
|---|---|---|---|
| `DATABASE_URL` | evet | — | `file:./dev.db?connection_limit=1` (SQLite) veya `postgresql://…` |
| `JWT_SECRET` | evet | — | En az 16 karakter, rastgele |
| `JWT_EXPIRES_IN` | hayır | `12h` | Oturum süresi |
| `PORT` | hayır | `4000` | API portu |
| `CORS_ORIGIN` | hayır | `*` | İzinli arayüz adresleri (virgülle ayrılmış) |
| `MAX_ADMINS` / `MAX_VIEWERS` | hayır | `3` / `7` | Aktif hesap sınırları |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_FULL_NAME` | ilk kurulumda | `admin`, —, `Yönetici` | İlk yönetici (yalnızca hiç kullanıcı yokken) |
| `SEED_DRIVERS` | hayır | — | İlk kurulumda eklenecek şoförler (virgülle) |
| `VITE_API_URL` (arayüz, derleme zamanı) | hayır | boş | API kök adresi; boşsa aynı adresteki `/api` |
| `POSTGRES_PASSWORD`, `WEB_PORT`, `API_PORT` | Docker | —, `8080`, `4000` | Yalnızca `docker-compose.yml` |

## API özeti

Tüm uçlar `/api` altındadır; `login` ve `health` dışında `Authorization: Bearer <token>` gerekir.
Yazma işlemleri yalnızca yöneticiye açıktır.

| Uç | Açıklama |
|---|---|
| `POST /auth/login`, `GET /auth/me`, `POST /auth/change-password` | Kimlik |
| `GET /rotation` | Sıradaki şoför ve sıra listesi |
| `POST /rotation/assign` | Görev Ver |
| `POST /rotation/set-current` | Manuel sıra değişikliği (neden zorunlu) |
| `GET/POST /drivers`, `PATCH /drivers/:id`, `PUT /drivers/order` | Şoförler |
| `GET /duties`, `POST /duties/:id/cancel` | Görev geçmişi, iptal |
| `GET/POST /leaves`, `POST /leaves/:id/cancel` | İzin / rapor |
| `GET /reports/summary`, `/reports/export.csv`, `/reports/export.pdf` | Raporlar |
| `GET /audit` | İşlem kayıtları (yönetici) |
| `GET/POST /users`, `PATCH /users/:id` | Kullanıcılar (yönetici) |
| `GET /events?token=…` | Canlı eşitleme (SSE) |
