# Backend API Gateway Service - JB Laundry POS

Layanan backend gerbang API berbasis **Node.js**, **Express.js**, dan **Prisma ORM (PostgreSQL)** untuk mendigitalkan sistem Point-of-Sale dan rekapitulasi kas masuk otomatis JB Laundry.

---

## 1. Arsitektur Berlapis (Layered Architecture)

Backend dibangun dengan pemisahan tanggung jawab yang modular dan terstruktur:

* `src/config/`: Mengelola variabel lingkungan (`env.js`), koneksi basis data singleton (`prisma.js`), dan klien Axios Server-to-Server (`axios.js`).
* `src/middlewares/`:
  * `validate.middleware.js`: Menjalankan validasi payload otomatis menggunakan skema Joi sebelum memasuki kontroler rute.
  * `error.middleware.js`: Menangani galat terpusat (Prisma P2002, P2025, network error Axios, dan validasi).
* `src/validations/`: Definisi skema aturan validasi request body dan query parameters.
* `src/services/`: Logika bisnis dan integrasi klien ke microservice eksternal AI & Data Science (`aiDsClient.service.js`).
* `src/routes/v1/`: Definisi endpoint REST API dengan awalan `/api/v1`.
* `src/utils/`: Standardisasi format pengembalian respons JSON (`response.js`).

---

## 2. Aturan Validasi Input (Joi)

Seluruh payload yang masuk ke backend diperiksa secara ketat oleh skema Joi di `src/validations/`:

1. **`order.validation.js`:**
   * Kategori `KILOAN`: Berat cucian (`weight_kg`) wajib bernilai angka desimal positif $> 0$ kg.
   * Kategori `SATUAN`: Kuantitas wajib $\ge 1$ pcs dan setiap item pada `item_details` wajib menyertakan `service_id` valid serta tarif satuan.
   * `parseWhatsAppChat`: Teks chat mentah (`raw_chat_text`) wajib memiliki panjang minimal 3 karakter.
2. **`transaction.validation.js`:**
   * Metode pembayaran (`payment_method`) dibatasi secara ketat hanya menerima: `CASH`, `QRIS`, atau `BCA_TRANSFER`.
   * Nominal bayar (`amount`) wajib berupa bilangan bulat positif.
3. **`service.validation.js`:**
   * Kode layanan unik (`code`), nama, kategori, unit (`KG` atau `PCS`), tarif dalam rupiah, dan durasi pengerjaan dasar (jam).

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

# Mendorong perubahan skema langsung ke basis data PostgreSQL (Dev)
npx prisma db push

# Mengisi basis data dengan data akun dan katalog tarif resmi JB Laundry
npm run prisma:seed

# Membuka GUI interaktif visual basis data
npx prisma studio
```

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

### C. Uji Penolakan Validasi Berat Kiloan Negatif (Joi)
```bash
curl -X POST http://localhost:5000/api/v1/orders \
  -H "Content-Type: application/json" \
  -d '{
    "customer_name": "Budi",
    "customer_phone": "081234567890",
    "service_id": "00000000-0000-0000-0000-000000000000",
    "category": "KILOAN",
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
      "message": "Berat cucian kiloan harus berupa angka positif lebih dari 0 kg."
    }
  ]
}
```
