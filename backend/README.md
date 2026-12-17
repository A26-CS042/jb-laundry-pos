# Backend API Gateway Service - JB Laundry POS

Layanan backend gerbang API berbasis **Node.js**, **Express.js**, dan **Prisma ORM (PostgreSQL)** untuk mendigitalkan sistem Point-of-Sale dan rekapitulasi kas masuk otomatis JB Laundry.

---

## 1. Arsitektur Berlapis (Layered Architecture)

Backend dibangun dengan pemisahan tanggung jawab yang modular dan terstruktur:

* `src/config/`: Variabel lingkungan (`env.ts`), koneksi basis data singleton (`prisma.ts`), dan klien Axios Server-to-Server (`axios.ts`).
* `src/middlewares/`:
  * `requestId.middleware.ts`: Pembacaan/pembuatan `X-Request-Id` dan propagasi per-request via `AsyncLocalStorage` (`src/utils/requestContext.ts`) hingga klien Axios ke FastAPI.
  * `auth.middleware.ts`: Autentikasi JWT (`HttpOnly` cookie / `Bearer`), `optionalAuthenticate` (pick-up publik vs eskalasi staf), RBAC (`OWNER`/`STAFF`), dan cek `Origin` CSRF.
  * `rateLimit.middleware.ts`: Pembatasan laju permintaan in-memory per IP (`POST /auth/login`, `POST /chat`, dan `/api/v1`).
  * `validate.middleware.ts`: Validasi body/query/params dengan skema Joi sebelum masuk kontroler.
  * `error.middleware.ts`: Penanganan galat terpusat (`AppError`, Prisma P2002/P2025/P2034, payload > `256kb` -> 413, sanitasi 500 di production, dan sanitasi error Axios tanpa membocorkan header/detail internal).
* `src/validations/`: Skema Joi request body, query, dan params.
* `src/routes/v1/`: Definisi endpoint dengan awalan `/api/v1` (`auth`, `ai`, `chat`, `chat-inbox`, `chat/sessions`, `pickups`, `orders`, `transactions`, `services`, `settings`, `dashboard`, `reports`, `customers`, `health`, `health/ready`).
* `src/controllers/`: Penerjemah HTTP request/response yang tipis.
* `src/services/`: Logika bisnis: kalkulasi tarif (`pricing.service.ts`), pemuatan tarif & pembulatan dari DB (`tariff.service.ts`), pesanan + kode lacak 8 karakter (`order.service.ts`), nota & rincian item satuan (`receipt.service.ts`), antrean pick-up (`pickup.service.ts`), chat inbox 2-arah (`chatInbox.service.ts`), pembayaran konkuren (`transaction.service.ts`), dasbor/laporan (`dashboard.service.ts`, `report.service.ts`), pelanggan RFM (`customer.service.ts`), dan klien AI/DS (`aiDsClient.service.ts`).
* `src/utils/`: Format respons JSON, `AppError`, `asyncHandler`, `requestContext`, dan generator `order_code` serta `tracking_code`.

Kontrak lengkap endpoint ada di [`docs/api-contract.md`](../docs/api-contract.md).

---

## 2. Aturan Validasi Input (Joi)

Model layanan mengikuti standar 3-dimensi DS (`clothing_type`, `laundry_type`, `additional_service`).

1. **`order.validation.ts`:**
   * `BIASA` / `BIASA_SATUAN`: `weight_kg` wajib $> 0$ kg (maks 50 kg). `SATUAN`: `weight_kg` harus 0.
   * `SATUAN` / `BIASA_SATUAN`: `satuan_price` wajib bilangan bulat $> 0$. `BIASA`: harus 0.
   * `laundry_type = KHUSUS` wajib memilih `SETRIKA`, `SETRIKA_EXPRESS`, atau `SETRIKA_KILAT`.
   * `parseWhatsAppChat`: `raw_chat_text` minimal 3 karakter.
2. **`transaction.validation.ts`:**
   * `payment_method` hanya `CASH`, `QRIS`, atau `BCA_TRANSFER`; `amount` bilangan bulat positif dan tidak melebihi sisa tagihan (dicek di service).
3. **`service.validation.ts`:**
   * Tarif per dimensi (`dimension`, `code`, `pricing_unit`, `price`, `default_duration_hours`).

Tarif dan aturan pembulatan disimpan di tabel `services` dan `settings`, bukan di kode.

---

## 3. Skrip Basis Data (Prisma ORM)

Perintah manajemen basis data yang tersedia pada `package.json`:

```bash
# Memvalidasi sintaks dan relasi skema Prisma
npm run prisma:validate

# Memformat file schema.prisma
npm run prisma:format

# Meng-generate Prisma Client TypeScript/JavaScript engine
npm run prisma:generate

# Membuat & menerapkan migrasi skema ke basis data PostgreSQL (Dev)
npm run prisma:migrate

# Menerapkan migrasi yang sudah ada (Staging / Production)
npx prisma migrate deploy

# Mengisi tarif 3-dimensi & aturan pembulatan (serta akun demo hanya bila NODE_ENV != production)
npm run prisma:seed
# Opsional di non-production: hanya seed tarif & settings tanpa akun demo
npm run prisma:seed -- --master-only

# Menjalankan unit test kalkulasi tarif & validasi Joi (tanpa DB)
npm test

# Menjalankan pengujian integrasi seluruh endpoint /api/v1 ke database uji
npm run test:integration

# Membuka GUI interaktif visual basis data
npx prisma studio
```

---

### Pengujian Integrasi

`npm run test:integration` menjalankan aplikasi Express sungguhan terhadap PostgreSQL dan stub FastAPI lokal (`tests/integration/`):

* **Database uji:** memakai `TEST_DATABASE_URL`, atau `DATABASE_URL` dengan nama database diganti `jb_laundry_test`. Migrasi diterapkan otomatis (`prisma migrate deploy`) dan seluruh tabel dikosongkan di antara pengujian, sehingga runner **menolak berjalan** bila nama database tidak berakhiran `_test`. Database pengembangan (`jb_laundry_db`) tidak disentuh.
* **Cakupan:** seluruh endpoint `/api/v1`, penolakan input tidak valid oleh Joi (tanpa data tersimpan), persistensi `orders`, `transactions`, dan `ai_parsing_logs`, pembayaran bersamaan, fallback saat FastAPI error, timeout, atau offline (stub dengan `FASTAPI_TIMEOUT_MS=500`), serta autentikasi (cookie HttpOnly & Bearer), matriks akses `OWNER`/`STAFF`, dan cek `Origin` untuk request bercookie. Runner memasang `JWT_SECRET` dan atribut cookie khusus pengujian, jadi `.env` lokal tidak perlu diubah.
* **CI:** dijalankan otomatis di GitHub Actions dengan container PostgreSQL sementara.

---

## 4. Pengujian Endpoint API

### A. Health Check Gateway
```bash
curl -X GET http://localhost:5000/api/v1/health
```

Respons yang diharapkan:
```json
{
  "status": "success",
  "message": "Backend Express API Gateway JB Laundry siap melayani.",
  "data": {
    "service": "JB Laundry Backend Gateway",
    "environment": "development",
    "version": "1.0.0",
    "uptime_seconds": 12,
    "gateway_pattern": "Strict Server-to-Server Gateway (Frontend -> Express -> FastAPI)"
  }
}
```

### B. Login Kasir (wajib untuk endpoint kasir & pemilik)
Isi `JWT_SECRET` di `.env` terlebih dahulu (lihat `.env.example`), lalu login memakai akun demo hasil seed:
```bash
curl -X POST http://localhost:5000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "kasir.demo@example.com", "password": "<kata sandi akun demo>"}'
```

Salin `data.access_token` dari respons dan kirim sebagai header `Authorization: Bearer <access_token>` pada contoh berikut. Browser memakai cookie `HttpOnly` yang dipasang otomatis oleh respons login.

### C. Uji WhatsApp Parser (Ekstraksi Chat via Gateway)
```bash
curl -X POST http://localhost:5000/api/v1/ai/parse-whatsapp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <access_token>" \
  -d '{"raw_chat_text": "Halo kak mau cuci kiloan 5 kg tolong dijemput ya"}'
```

### D. Buat Pesanan Kiloan
```bash
curl -X POST http://localhost:5000/api/v1/orders \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <access_token>" \
  -d '{
    "customer_name": "Pelanggan Demo 1",
    "customer_phone": "081200000001",
    "clothing_type": "BIASA",
    "laundry_type": "REGULER",
    "additional_service": "TIDAK_ADA",
    "weight_kg": 3.5
  }'
```

Respons `201 Created` dengan `total_price: 25000` (3,5 kg x Rp7.000 = Rp24.500, dibulatkan ke Rp1.000 terdekat).

### E. Uji Penolakan Validasi Berat Kiloan Negatif (Joi)
```bash
curl -X POST http://localhost:5000/api/v1/orders \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <access_token>" \
  -d '{
    "customer_name": "Pelanggan Demo 1",
    "customer_phone": "081200000001",
    "clothing_type": "BIASA",
    "laundry_type": "REGULER",
    "weight_kg": -3
  }'
```

Respons yang diharapkan: Status HTTP `400 Bad Request` dengan pesan error:
```json
{
  "status": "error",
  "message": "Validasi input tidak sesuai ketentuan",
  "errors": [
    {
      "field": "weight_kg",
      "message": "Berat cucian kiloan harus lebih dari 0 kg."
    }
  ]
}
```

### F. Catat Pembayaran
```bash
curl -X POST http://localhost:5000/api/v1/transactions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <access_token>" \
  -d '{ "order_id": "<id dari langkah D>", "payment_method": "QRIS", "amount": 25000 }'
```

---

## 5. Deployment ke Vercel (Auto-Deploy via GitHub Actions)

Backend Express dirancang agar dapat berjalan sebagai serverless app di **Vercel** (`src/index.ts` dan `vercel.json`) dengan auto-deploy melalui `.github/workflows/deploy-backend.yml` setiap ada perubahan pada `backend/**` di branch `development` atau `main` (mengatasi batasan Vercel Hobby pada repositori GitHub Organization).

### A. Persiapan Database PostgreSQL Cloud (Neon / Supabase)
1. Buat database PostgreSQL cloud di Neon atau Supabase.
2. Siapkan dua connection string:
   - **Pooled URL** (host `-pooler` di Neon atau Transaction Pooler port `6543` + `?pgbouncer=true` di Supabase) untuk `DATABASE_URL` di Vercel.
   - **Direct URL** (unpooled) untuk menjalankan migrasi Prisma pertama kali dan auto-migrate di CI.
3. Jalankan migrasi dan seed awal sekali dari lokal:
   ```bash
   cd backend
   DATABASE_URL="<DIRECT_URL>" npx prisma migrate deploy
   DATABASE_URL="<DIRECT_URL>" npm run prisma:seed
   ```

### B. Persiapan Project & Environment Variables di Vercel
1. Buat project Vercel kosong (atau link folder `backend/` via `npx vercel link` sekali dari lokal). Karena deployment dikirim dari folder `backend/` oleh CLI, biarkan **Root Directory** pada pengaturan project Vercel kosong dan **Framework Preset** set ke `Express` (atau ikuti `vercel.json`).
2. Tambahkan Environment Variables di Vercel (**Settings -> Environment Variables**):
   - `NODE_ENV` = `production` (build tetap aman karena `vercel.json` memasang devDependencies lewat `npm ci --include=dev`)
   - `DATABASE_URL` = `<POOLED_CONNECTION_STRING>`
   - `CLIENT_ORIGIN` = `https://domain-umkm.com,https://kasir.domain-umkm.com` (multi-origin dipisah koma; pergantian domain cukup via env tanpa ubah kode; wildcard terbuka `*` ditolak karena `credentials: true`)
   - `PUBLIC_WEB_URL` = `https://domain-umkm.com` (domain publik frontend untuk tautan nota `/nota/:orderId`)
   - `BUSINESS_TIMEZONE` = `Asia/Jakarta`
   - `BUSINESS_NAME` = `JB Laundry`
   - `FASTAPI_SERVICE_URL` = `<URL_FASTAPI_PROD>` (opsional; jika kosong/offline, fallback lokal tetap aktif)
   - `FASTAPI_TIMEOUT_MS` = `2000`
   - `FASTAPI_CUSTOM_HEADERS` = `""` (opsional)
   - `JWT_SECRET` = string acak minimal 32 karakter, berbeda per environment (**wajib**; tanpa ini login & seluruh endpoint internal ditolak)
   - `AUTH_COOKIE_SAMESITE` = `none` bila frontend dan backend berada di situs berbeda, atau `lax` bila berbagi domain induk; `AUTH_COOKIE_SECURE` biarkan kosong (otomatis `true` di production)
   - `AUTH_COOKIE_DOMAIN` = kosong, atau domain induk bersama (misal `.domain-umkm.com`)
   - Opsional rate limit & payload: batas body request adalah `256kb`; rate limiter dapat disesuaikan via `RATE_LIMIT_LOGIN_WINDOW_MS`, `RATE_LIMIT_LOGIN_MAX`, `RATE_LIMIT_CHAT_WINDOW_MS`, `RATE_LIMIT_CHAT_MAX`, `RATE_LIMIT_API_WINDOW_MS`, `RATE_LIMIT_API_MAX` (lihat `.env.example`).
3. **Khusus environment Production:** isi `PUBLIC_WEB_URL` secara eksplisit dengan URL frontend produksi agar tautan nota tidak mengarah ke `localhost`, dan batasi `CLIENT_ORIGIN` hanya ke origin frontend produksi (tanpa `*` terbuka). Daftar yang sama juga dipakai untuk cek `Origin` pada request bercookie.
4. **Seed Production Guard (`prisma/seed.ts`):** saat `NODE_ENV=production`, skrip seed otomatis melewati pembuatan akun demo (`Password123!`) dan hanya mengisi master tarif & `settings`. Buat akun `OWNER`/`STAFF` produksi secara terpisah dengan kata sandi unik.

### C. Konfigurasi GitHub Repository Secrets
Tambahkan secrets berikut pada repo GitHub (**Settings -> Secrets and variables -> Actions**):
- `VERCEL_TOKEN`: Personal Access Token dari akun Vercel (**Account Settings -> Tokens**).
- `VERCEL_ORG_ID`: ID organisasi/akun Vercel (terlihat di `.vercel/project.json` setelah `vercel link`).
- `VERCEL_PROJECT_ID`: ID project backend Vercel (terlihat di `.vercel/project.json`).
- `DIRECT_DATABASE_URL` *(opsional)*: Direct connection string PostgreSQL agar workflow otomatis menjalankan `npx prisma migrate deploy` sebelum deploy (bisa juga memakai `DATABASE_URL` jika sama).

### D. Penggunaan Plug-and-Play di Frontend
Setelah backend live, tim frontend cukup mengatur `frontend/.env`:
```env
VITE_API_BASE_URL=https://api.domain-umkm.com/api/v1
```
lalu menjalankan `npm run dev` di folder `frontend/` tanpa perlu menyalakan server backend maupun database lokal.
