# Backend API Gateway Service - JB Laundry POS

Layanan backend gerbang API berbasis **Node.js**, **Express.js**, dan **Prisma ORM (PostgreSQL)** untuk mendigitalkan sistem Point-of-Sale dan rekapitulasi kas masuk otomatis JB Laundry.

---

## 1. Arsitektur Berlapis (Layered Architecture)

Backend dibangun dengan pemisahan tanggung jawab yang modular dan terstruktur:

* `src/config/`: Variabel lingkungan (`env.ts`), koneksi basis data singleton (`prisma.ts`), dan klien Axios Server-to-Server (`axios.ts`).
* `src/middlewares/`:
  * `validate.middleware.ts`: Validasi body/query/params dengan skema Joi sebelum masuk kontroler.
  * `error.middleware.ts`: Penanganan galat terpusat (`AppError`, Prisma P2002/P2025/P2034, DB tidak terjangkau, network error Axios).
* `src/validations/`: Skema Joi request body, query, dan params.
* `src/routes/v1/`: Definisi endpoint dengan awalan `/api/v1` (`orders`, `transactions`, `services`, `ai`).
* `src/controllers/`: Penerjemah HTTP request/response yang tipis.
* `src/services/`: Logika bisnis: kalkulasi tarif (`pricing.service.ts`), pemuatan tarif & pembulatan dari DB (`tariff.service.ts`), pesanan, pembayaran, dan klien AI/DS (`aiDsClient.service.ts`).
* `src/utils/`: Format respons JSON, `AppError`, `asyncHandler`, dan generator kode order.

Kontrak lengkap endpoint ada di [`docs/api-contract.md`](../docs/api-contract.md).

---

## 2. Aturan Validasi Input (Joi)

Model layanan mengikuti standar 3-dimensi DS (`clothing_type`, `laundry_type`, `additional_service`).

1. **`order.validation.ts`:**
   * `BIASA` / `BIASA_SATUAN`: `weight_kg` wajib $> 0$ kg (maks 999.99). `SATUAN`: `weight_kg` harus 0.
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

# Mengisi basis data dengan akun demo, tarif 3-dimensi, dan aturan pembulatan
npm run prisma:seed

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
* **Cakupan:** seluruh endpoint `/api/v1`, penolakan input tidak valid oleh Joi (tanpa data tersimpan), persistensi `orders`, `transactions`, dan `ai_parsing_logs`, pembayaran bersamaan, serta fallback saat FastAPI error, timeout, atau offline (stub dengan `FASTAPI_TIMEOUT_MS=500`).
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

### B. Uji WhatsApp Parser (Ekstraksi Chat via Gateway)
```bash
curl -X POST http://localhost:5000/api/v1/ai/parse-whatsapp \
  -H "Content-Type: application/json" \
  -d '{"raw_chat_text": "Halo kak mau cuci kiloan 5 kg tolong dijemput ya"}'
```

### C. Buat Pesanan Kiloan
```bash
curl -X POST http://localhost:5000/api/v1/orders \
  -H "Content-Type: application/json" \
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

### D. Uji Penolakan Validasi Berat Kiloan Negatif (Joi)
```bash
curl -X POST http://localhost:5000/api/v1/orders \
  -H "Content-Type: application/json" \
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

### E. Catat Pembayaran
```bash
curl -X POST http://localhost:5000/api/v1/transactions \
  -H "Content-Type: application/json" \
  -d '{ "order_id": "<id dari langkah C>", "payment_method": "QRIS", "amount": 25000 }'
```
