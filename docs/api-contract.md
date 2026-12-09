# Kontrak API Backend Express — JB Laundry POS (A26-CS042)

Base URL lokal: `http://localhost:5000/api/v1`. Frontend **tidak** memanggil FastAPI langsung; semua lewat Express.

Model layanan mengikuti standar 3-dimensi DS di Project Hub (26 Nov 2026). Enum lama `service_code` (`CKR`, `CKE`, `CKK`, dst.) sudah tidak dipakai di endpoint pesanan.

## 1. Format respons

Sukses:

```json
{ "status": "success", "message": "…", "data": {}, "meta": {} }
```

Gagal:

```json
{ "status": "error", "message": "…", "errors": [{ "field": "weight_kg", "message": "…" }] }
```

| HTTP | Kapan |
| --- | --- |
| `400` | Payload/query/param gagal validasi Joi |
| `401` | Belum login, token tidak valid/kedaluwarsa, atau akun sudah dinonaktifkan |
| `403` | Peran tidak berhak (misal `STAFF` membuka dasbor), login ke akun nonaktif, atau `Origin` request bercookie tidak terdaftar |
| `404` | Pesanan tidak ditemukan |
| `409` | Pesanan sudah lunas / dibatalkan, atau bentrok dengan kasir lain (coba lagi) |
| `413` | Ukuran payload request melebihi batas maksimum (`256kb`) |
| `422` | Lolos Joi tetapi melanggar aturan bisnis (tarif tidak aktif, nominal melebihi sisa tagihan, biaya kiloan Rp0) |
| `429` | Terlalu banyak permintaan (rate limit terlampaui; lihat header `Retry-After`) |
| `500` | Konfigurasi server belum lengkap (misal tabel `settings` kosong atau `JWT_SECRET` belum diisi) |
| `503` | Basis data atau layanan AI/DS tidak dapat dijangkau |

## 2. Enum

| Field | Nilai |
| --- | --- |
| `clothing_type` | `BIASA`, `SATUAN`, `BIASA_SATUAN` |
| `laundry_type` | `REGULER`, `EXPRESS`, `KILAT`, `KHUSUS` |
| `additional_service` | `TIDAK_ADA`, `SETRIKA`, `SETRIKA_EXPRESS`, `SETRIKA_KILAT`, `TREATMENT`, `LAINNYA` |
| `order_source` | `WALK_IN`, `WHATSAPP` |
| `order_status` | `RECEIVED`, `PROCESSING`, `READY`, `COMPLETED`, `CANCELLED` |
| `payment_status` | `UNPAID`, `PAID` |
| `payment_method` | `CASH`, `QRIS`, `BCA_TRANSFER` |

## 3. Rumus tagihan (dihitung di backend)

Tarif diambil dari tabel `services`, aturan pembulatan dari tabel `settings` (`price_rounding_mode` = `NEAREST`/`FLOOR`, `price_rounding_unit` = `1000`). Default: dibulatkan ke Rp1.000 terdekat (Rp24.500 → Rp25.000).

| `clothing_type` | Rumus `total_price` |
| --- | --- |
| `BIASA` | `round(weight_kg × tarif_laundry) + biaya flat layanan tambahan` |
| `BIASA` + `laundry_type = KHUSUS` | `round(weight_kg × tarif_setrika)` (wajib `SETRIKA` / `SETRIKA_EXPRESS` / `SETRIKA_KILAT`) |
| `SATUAN` | `satuan_price` (input manual kasir) |
| `BIASA_SATUAN` | biaya kiloan `BIASA` + `satuan_price` |

Biaya flat per nota hanya untuk layanan tambahan ber-`pricing_unit = PER_ORDER` (saat ini `TREATMENT` +Rp10.000). Varian setrika di luar `KHUSUS` hanya label dan tidak menambah biaya, sesuai rumus Project Hub. Untuk `SATUAN`, `additional_service` hanya label; nominal sudah termasuk di `satuan_price`.

Frontend boleh menampilkan pratinjau harga memakai `GET /services`, tetapi nilai yang tersimpan selalu hasil hitungan backend.

## 4. Endpoint

### Autentikasi & hak akses

Login menghasilkan JWT (HS256) yang dipasang sebagai cookie `HttpOnly` (nama default `jbl_session`). Frontend web cukup mengirim request dengan `withCredentials: true`; klien non-browser boleh memakai header `Authorization: Bearer <access_token>`. Bila keduanya ada, cookie yang dipakai. Peran dan status aktif dibaca ulang dari database di setiap request, sehingga akun yang dinonaktifkan atau diturunkan perannya langsung kehilangan akses walau tokennya belum kedaluwarsa.

| Akses | Endpoint |
| --- | --- |
| Publik | `GET /health`, `GET /services`, `GET /orders/:id/receipt`, `POST /chat`, `POST /auth/login`, `POST /auth/logout` |
| Kasir (`STAFF` & `OWNER`) | `GET /auth/me`, `POST /orders`, `GET /orders`, `GET /orders/:id`, `GET /orders/:id/whatsapp-link`, `POST /transactions`, `POST /ai/parse-whatsapp` |
| Pemilik (`OWNER`) | `GET /dashboard/*`, `GET /reports/cash`, `POST /ai/predict-churn` |

Tanpa token `401`, peran tidak sesuai `403`. Autentikasi dicek sebelum validasi Joi, jadi request anonim tidak menerima detail validasi.

Proteksi CSRF: request `POST`/`PUT`/`PATCH`/`DELETE` yang diautentikasi lewat cookie wajib membawa header `Origin` (atau `Referer`) yang terdaftar di `CLIENT_ORIGIN`; bila tidak, `403`. Browser mengirim header ini otomatis. Request ber-header Bearer tidak dicek.

#### `POST /auth/login`

| Field | Tipe | Aturan |
| --- | --- | --- |
| `email` | string | wajib, format email, tidak peka huruf besar/kecil |
| `password` | string | wajib, maks 128 |
| `remember_me` | boolean | opsional, default `false` |

Respons `200` dengan `Set-Cookie: jbl_session=…; Path=/; HttpOnly; SameSite=Lax` dan `Cache-Control: no-store`:

```json
{
  "status": "success",
  "message": "Login berhasil. Selamat datang, Kasir Demo.",
  "data": {
    "user": { "id": "uuid", "name": "Kasir Demo", "email": "kasir.demo@example.com", "role": "STAFF" },
    "access_token": "eyJ…",
    "token_type": "Bearer",
    "expires_at": "2026-12-08T17:00:00.000Z"
  }
}
```

Tanpa `remember_me`, cookie berupa session cookie (hilang saat browser ditutup) dan token berlaku 12 jam. Dengan `remember_me: true`, cookie dan token berlaku 7 hari (`Max-Age=604800`). `access_token` untuk klien non-browser; frontend web tidak perlu menyimpannya (jangan ke `localStorage`).

Penolakan: `401` "Email atau kata sandi salah." (sama untuk email yang tidak terdaftar), `403` bila akun dinonaktifkan, `400` bila payload tidak valid.

#### `POST /auth/logout` (publik)

Menghapus cookie sesi dengan atribut yang sama seperti saat login. Jika cookie sesi ikut terkirim, header `Origin` (atau `Referer`) tetap wajib terdaftar di `CLIENT_ORIGIN` (`403` jika tidak) untuk mencegah logout CSRF lintas situs, sedangkan request tanpa cookie tetap berjalan normal. Token bersifat stateless: salinan token yang sudah dipegang klien tetap berlaku sampai `expires_at`.

#### `GET /auth/me`

Profil pengguna yang sedang login, `{ "id", "name", "email", "role" }`, untuk memulihkan sesi setelah halaman dimuat ulang. `401` bila sesi tidak valid.

### `GET /services`

Katalog tarif aktif dan aturan pembulatan.

```json
{
  "status": "success",
  "data": {
    "laundry_types": [
      { "code": "REGULER", "name": "Cuci Komplit Reguler", "pricing_unit": "PER_KG", "price": 7000, "default_duration_hours": 72 }
    ],
    "additional_services": [
      { "code": "TREATMENT", "name": "Treatment Noda / Khusus", "pricing_unit": "PER_ORDER", "price": 10000, "default_duration_hours": null }
    ],
    "rounding": { "mode": "NEAREST", "unit": 1000 }
  }
}
```

### `POST /orders`

| Field | Tipe | Aturan |
| --- | --- | --- |
| `customer_name` | string | wajib, 2–100 karakter |
| `customer_phone` | string | wajib, `08…` / `62…` / `+62…` |
| `pickup_address` | string \| null | opsional, maks 255 |
| `order_source` | enum | default `WALK_IN` |
| `clothing_type` | enum | wajib |
| `laundry_type` | enum | wajib |
| `additional_service` | enum | default `TIDAK_ADA`; wajib varian setrika bila `laundry_type = KHUSUS` |
| `weight_kg` | number | `BIASA`/`BIASA_SATUAN`: wajib `> 0`, maks 999.99, 2 desimal. `SATUAN`: `0` atau dikosongkan |
| `satuan_price` | integer | `SATUAN`/`BIASA_SATUAN`: wajib `> 0`. `BIASA`: `0` atau dikosongkan |
| `notes` | string \| null | opsional, maks 500 |
| `raw_whatsapp_text`, `ai_intent_result`, `ai_extracted_metadata` | — | opsional, diisi bila order berasal dari parser WA |

Contoh request (data dummy):

```json
{
  "customer_name": "Pelanggan Demo 1",
  "customer_phone": "081200000001",
  "clothing_type": "BIASA",
  "laundry_type": "REGULER",
  "additional_service": "TREATMENT",
  "weight_kg": 3.5
}
```

Respons `201`:

```json
{
  "status": "success",
  "message": "Pesanan JBL-20261127-001 berhasil dibuat.",
  "data": {
    "id": "uuid",
    "order_code": "JBL-20261127-001",
    "clothing_type": "BIASA",
    "laundry_type": "REGULER",
    "additional_service": "TREATMENT",
    "weight_kg": 3.5,
    "price_per_kg": 7000,
    "kiloan_subtotal": 25000,
    "additional_fee": 10000,
    "satuan_price": 0,
    "total_price": 35000,
    "order_status": "RECEIVED",
    "payment_status": "UNPAID",
    "amount_paid": 0,
    "amount_due": 35000,
    "created_by": null,
    "created_at": "2026-11-27T03:00:00.000Z"
  }
}
```

`price_per_kg`, `kiloan_subtotal`, `additional_fee`, dan `satuan_price` adalah snapshot saat order dibuat; perubahan tarif berikutnya tidak mengubah nota lama. `order_code` berurutan per tanggal WIB.

### `GET /orders`

Query: `page` (default 1), `limit` (default 20, maks 100), `order_status`, `payment_status`. Urut terbaru dulu. Saat kosong: `data: []`, `meta.total: 0`.

```json
{ "status": "success", "data": [ { "…": "ringkasan order + amount_paid + amount_due" } ], "meta": { "page": 1, "limit": 20, "total": 0, "total_pages": 0 } }
```

### `GET /orders/:id`

`:id` = UUID order. Mengembalikan field yang sama dengan `POST /orders` ditambah `transactions` (urut `paid_at`). `404` bila tidak ada.

### `POST /transactions`

| Field | Tipe | Aturan |
| --- | --- | --- |
| `order_id` | UUID | wajib |
| `payment_method` | enum | wajib: `CASH`, `QRIS`, `BCA_TRANSFER` |
| `amount` | integer | wajib `> 0`, tidak boleh melebihi sisa tagihan |
| `notes` | string \| null | opsional, maks 255 |

Pembayaran boleh dicicil. Order berubah menjadi `PAID` saat total pembayaran = `total_price`. Kembalian tunai tidak dicatat; kirim nominal tagihan, bukan uang yang diterima.

Respons `201`:

```json
{
  "status": "success",
  "message": "Pembayaran tercatat. Pesanan JBL-20261127-001 lunas.",
  "data": {
    "transaction": { "id": "uuid", "order_id": "uuid", "payment_method": "CASH", "amount": 35000, "paid_at": "…" },
    "order": { "id": "uuid", "order_code": "JBL-20261127-001", "total_price": 35000, "amount_paid": 35000, "amount_due": 0, "payment_status": "PAID" }
  }
}
```

Penolakan: `409` bila order sudah lunas atau dibatalkan, `422` bila `amount` melebihi sisa tagihan.

### `GET /orders/:id/receipt` (publik)

Data nota digital untuk halaman `/nota/:orderId`. Dapat dibuka siapa pun yang memegang tautan (ID order berupa UUID acak), jadi hanya memuat data yang wajar tercetak di nota: nomor HP disamarkan, alamat jemput, catatan, dan data chat/AI tidak ikut. Respons diberi header `Cache-Control: no-store` dan `X-Robots-Tag: noindex, nofollow`.

```json
{
  "status": "success",
  "data": {
    "id": "uuid",
    "order_code": "JBL-20261127-001",
    "business_name": "JB Laundry",
    "customer_name": "Pelanggan Demo 1",
    "customer_phone_masked": "0812****0001",
    "order_source": "WALK_IN",
    "order_status": "RECEIVED",
    "created_at": "2026-11-27T03:00:00.000Z",
    "service": {
      "clothing_type": "BIASA",
      "laundry_type": "REGULER",
      "laundry_type_name": "Cuci Komplit Reguler",
      "additional_service": "TREATMENT",
      "additional_service_name": "Treatment Noda / Khusus",
      "weight_kg": 3.5
    },
    "pricing": { "price_per_kg": 7000, "kiloan_subtotal": 25000, "additional_fee": 10000, "satuan_price": 0, "total_price": 35000 },
    "payment": { "status": "UNPAID", "amount_paid": 0, "amount_due": 35000, "methods": [], "last_paid_at": null },
    "estimated_completion": { "at": "2026-11-30T03:00:00.000Z", "source": "SLA" },
    "receipt_url": "http://localhost:5173/nota/uuid"
  }
}
```

`estimated_completion.source`: `MODEL` bila prediksi DS sudah tersimpan di order, `SLA` bila dihitung dari `default_duration_hours` tarif (Reguler 72 jam, Express 24, Kilat 12), atau `null` bila belum ada (misal `KHUSUS` yang durasinya belum diisi). `404` bila ID tidak ditemukan.

### `GET /orders/:id/whatsapp-link` (kasir)

Tautan `wa.me` siap buka untuk tombol "Kirim WhatsApp" di layar kasir. Memuat nomor lengkap pelanggan, jadi hanya bisa diakses `STAFF` & `OWNER`.

```json
{
  "status": "success",
  "data": {
    "order_id": "uuid",
    "order_code": "JBL-20261127-001",
    "wa_number": "6281200000001",
    "text": "Halo Kak Pelanggan Demo 1,\nterima kasih sudah mempercayakan cucian ke JB Laundry.\n\nNo. Nota: JBL-20261127-001\nLayanan: Cuci Komplit Reguler (3,5 kg)\nTambahan: Treatment Noda / Khusus\nTotal: Rp35.000\nPembayaran: Belum dibayar\nEstimasi selesai: Senin, 30 November 2026 pukul 10.00 WIB\n\nNota digital: http://localhost:5173/nota/uuid",
    "url": "https://wa.me/6281200000001?text=Halo%20Kak%20...",
    "receipt_url": "http://localhost:5173/nota/uuid"
  }
}
```

Nomor `08…`/`+62…`/`62…` dinormalisasi ke `62…`. Teks pesan tidak memuat nomor HP, alamat, maupun catatan internal, dan seluruhnya di-encode di parameter `text`. `422` bila nomor tidak bisa dipakai untuk wa.me.

### Dasbor pemilik (`/dashboard/...`)

Semua tanggal berformat `YYYY-MM-DD` dan dibaca dalam zona waktu outlet (`BUSINESS_TIMEZONE`, default WIB): transaksi pukul 00:10 WIB masuk ke tanggal hari itu. Rentang maksimal 366 hari; `to` sebelum `from` ditolak `400`. Kas masuk dihitung dari `transactions.paid_at`, sedangkan jumlah order, berat, dan tagihan dari `orders.created_at`; order `CANCELLED` tidak dihitung. Rentang tanpa data tetap `200` dengan angka 0 (empty state).

#### `GET /dashboard/summary?from&to`

Default: hari ini. Rekap kas masuk per metode (ketiga metode selalu ada) dan ringkasan order.

```json
{
  "status": "success",
  "data": {
    "range": { "from": "2026-11-27", "to": "2026-11-27", "timezone": "Asia/Jakarta", "days": 1 },
    "cash_in": {
      "total": 31000,
      "transactions": 2,
      "by_method": {
        "CASH": { "amount": 21000, "transactions": 1 },
        "QRIS": { "amount": 10000, "transactions": 1 },
        "BCA_TRANSFER": { "amount": 0, "transactions": 0 }
      }
    },
    "orders": { "count": 2, "total_weight_kg": 5, "total_billed": 41000, "outstanding": 0 }
  }
}
```

`outstanding` = sisa tagihan order periode ini (termasuk pembayaran yang masuk setelah periode).

#### `GET /dashboard/revenue-trend?from&to&granularity`

Default: 30 hari terakhir, `granularity=day` (`day` | `week` | `month`; minggu dimulai Senin). Seri lengkap untuk Recharts, periode kosong bernilai 0.

```json
{
  "status": "success",
  "data": {
    "range": { "from": "2026-10-29", "to": "2026-11-27", "timezone": "Asia/Jakarta", "days": 30 },
    "granularity": "day",
    "series": [
      { "period_start": "2026-11-26", "cash_in_total": 31000, "cash": 21000, "qris": 10000, "bca_transfer": 0, "transactions": 2, "orders": 2, "weight_kg": 5, "billed": 41000 }
    ],
    "totals": { "cash_in_total": 31000, "orders": 2, "billed": 41000 }
  }
}
```

#### `GET /dashboard/service-distribution?from&to`

Default: 30 hari terakhir. Distribusi order per `laundry_type`, `clothing_type`, dan `additional_service`, urut dari yang terbanyak.

```json
{
  "status": "success",
  "data": {
    "range": { "from": "2026-10-29", "to": "2026-11-27", "timezone": "Asia/Jakarta", "days": 30 },
    "by_laundry_type": [{ "code": "EXPRESS", "name": "Cuci Komplit Express", "orders": 2, "weight_kg": 2, "billed": 55000 }],
    "by_clothing_type": [{ "code": "BIASA", "name": "Kiloan", "orders": 2, "weight_kg": 5, "billed": 41000 }],
    "by_additional_service": [{ "code": "TIDAK_ADA", "name": "Tanpa Layanan Tambahan", "orders": 3, "weight_kg": 5, "billed": 76000 }]
  }
}
```

#### `GET /dashboard/load-projection?date`

Default: besok. Meneruskan prediksi Demand Forecasting dari FastAPI (`POST /api/v1/predict-demand` dengan payload `{ n_days, history, as_of }` dari riwayat 21 hari terakhir di PostgreSQL, timeout 2000 ms). Bila layanan DS gagal atau offline, dipakai baseline rata-rata 4 hari yang sama di minggu-minggu sebelumnya (hari tanpa order dihitung 0); bila belum ada riwayat sama sekali, nilainya `null`.

```json
{
  "status": "success",
  "data": {
    "date": "2026-11-28",
    "predicted_orders": 7.5,
    "predicted_weight_kg": 24.38,
    "predicted_revenue_rp": null,
    "data_source": null,
    "forecasts": [],
    "source": "BASELINE",
    "is_fallback": true,
    "baseline_samples": [{ "date": "2026-11-21", "orders": 10, "weight_kg": 32.5 }],
    "warning": "Model prediksi belum tersedia. Proyeksi memakai rata-rata 4 hari yang sama sebelumnya."
  },
  "meta": { "is_fallback": true }
}
```

`source`: `MODEL` (dari FastAPI), `BASELINE`, atau `null`.

### `GET /reports/cash?from&to` (laporan kas untuk PDF)

Default: hari ini. Aturan tanggal sama dengan dasbor (WIB, maksimal 366 hari). Data siap dipetakan ke template cetak PDF A4 (`window.print()` / `jsPDF`): label tanggal dan Rupiah sudah diformat dalam Bahasa Indonesia. Total per metode dan tabel harian dihitung dari baris transaksi yang sama dengan yang dicetak (order `CANCELLED` dikecualikan), jadi selalu cocok. Nomor HP pelanggan tidak ikut.

```json
{
  "status": "success",
  "message": "Laporan kas 6 Oktober 2026 - 8 Oktober 2026 siap dicetak.",
  "data": {
    "report": {
      "title": "Laporan Rekapitulasi Kas",
      "business_name": "JB Laundry",
      "period": { "from": "2026-10-06", "to": "2026-10-08", "timezone": "Asia/Jakarta", "days": 3, "label": "6 Oktober 2026 - 8 Oktober 2026" },
      "generated_at": "2026-10-12T05:00:00.000Z",
      "generated_at_label": "Senin, 12 Oktober 2026 pukul 12.00 WIB"
    },
    "summary": { "cash_in_total": 41000, "cash_in_total_label": "Rp41.000", "transactions": 3 },
    "by_method": [
      { "method": "CASH", "label": "Tunai", "amount": 21000, "amount_label": "Rp21.000", "transactions": 1 },
      { "method": "QRIS", "label": "QRIS", "amount": 10000, "amount_label": "Rp10.000", "transactions": 1 },
      { "method": "BCA_TRANSFER", "label": "Transfer BCA", "amount": 10000, "amount_label": "Rp10.000", "transactions": 1 }
    ],
    "operational": { "orders": 3, "total_weight_kg": 5.5, "total_billed": 76000, "total_billed_label": "Rp76.000", "outstanding": 35000, "outstanding_label": "Rp35.000" },
    "daily": [
      { "date": "2026-10-06", "label": "Selasa, 6 Okt 2026", "cash": 21000, "qris": 10000, "bca_transfer": 0, "total": 31000, "total_label": "Rp31.000", "transactions": 2 }
    ],
    "transactions": [
      { "no": 1, "paid_at": "2026-10-05T17:35:00.000Z", "paid_at_label": "06/10/2026 00.35", "order_code": "JBL-20261006-001", "customer_name": "Pelanggan Demo 1", "service_label": "Cuci Komplit Reguler - 3 kg", "payment_method": "CASH", "payment_method_label": "Tunai", "amount": 21000, "amount_label": "Rp21.000" }
    ],
    "is_empty": false,
    "empty_message": null
  }
}
```

Periode tanpa kas masuk tetap `200` dengan `is_empty: true`, total 0, dan `empty_message` seperti "Nihil transaksi: tidak ada kas masuk pada periode 1 September 2026." untuk ditampilkan di PDF.

### `POST /ai/parse-whatsapp`

Menerima `{ "raw_chat_text": "…" }`, memvalidasi dengan Joi (minimal 3 karakter), lalu meneruskan ke `POST /api/v1/parse-chat` FastAPI dan mencatat hasilnya ke `ai_parsing_logs`. Format entitas sudah selaras dengan model 3-dimensi DS (`clothing_type`, `laundry_type`, `additional_service`, `service_name`, `estimated_weight_kg`, `pickup_address`, `notes`, `needs_manual_review`) serta 5 intent (`PEMESANAN`, `TANYA_STATUS`, `TANYA_TARIF`, `KELUHAN`, `OUT_OF_DOMAIN`).

### `POST /ai/predict-churn`

Menerima 11 fitur perilaku pelanggan DS (`frequency`, `total_belanja_rp`, `rata_belanja_rp`, `total_berat_kg`, `rata_berat_kg`, `rasio_express_kilat`, `rasio_satuan`, `freq_layanan_tambahan`, `rata_jeda_hari`, `recency_hari`, `tenure_hari`) dan meneruskannya ke `POST /api/v1/predict-churn` FastAPI. Bila FastAPI offline/timeout, memakai heuristik fallback deterministik berdasarkan `recency_hari` dan `frequency`.

### `POST /chat` (proxy chatbot website, publik)

Menerima `{ "session_id": "…", "messages": [{ "role": "user" | "assistant", "content": "…" }] }` (atau `{ "message": "…", "session_id": "…" }`), meneruskannya ke `POST /api/v1/chat` FastAPI (UDRIL + Adaptive FAISS RAG + Server-Driven UI blocks), mencatat log intent ke `ai_parsing_logs`, serta mengembalikan balasan beserta `blocks`, `quick_replies`, `server_action`, `server_action_result`, dan fallback lokal bila layanan AI offline.

#### `server_action_result` untuk `LOOKUP_ORDER`

Endpoint ini publik, jadi `LOOKUP_ORDER` dari FastAPI hanya dieksekusi dengan referensi pesanan yang exact di `server_action.order_id`, dan hasilnya maksimal satu pesanan. `server_action.customer_name` diabaikan: potongan nama tidak pernah dipakai untuk mencari pesanan, sehingga input generik atau parsial tidak mengembalikan data pelanggan lain.

| `server_action.order_id` | Hasil |
| --- | --- |
| UUID order (dari tautan nota `/nota/:id`) | `matched_by: "ORDER_ID"`, ringkasan nota: `id`, `order_code`, `customer_name`, `order_status`, `payment_status`, `total_price`, `created_at`, `receipt_url` |
| Kode nota utuh `JBL-YYYYMMDD-NNN`; boleh diawali `#`, huruf kecil, atau dipisah spasi | `matched_by: "ORDER_CODE"`, status saja: `order_code`, `order_status`, `payment_status`, `created_at` |
| Kosong, termasuk bila FastAPI hanya mengirim `customer_name` | `found: false`, `reason: "ORDER_REFERENCE_REQUIRED"`, tanpa query database |
| Bentuk lain (potongan kode, `JB-205`, nama, wildcard `%`) | `found: false`, `reason: "INVALID_ORDER_REFERENCE"`, tanpa query database |

Kode nota berurutan per hari sehingga mudah ditebak, maka pencarian dengan kode nota tidak mengembalikan UUID, `receipt_url`, nama pelanggan, maupun nominal tagihan. `reason` lain: `NOT_FOUND` (format valid, pesanan tidak ada) dan `LOOKUP_UNAVAILABLE` (basis data gagal dibaca). Saat `found: true`, `reason` bernilai `null`.

```json
{
  "type": "LOOKUP_ORDER",
  "found": true,
  "matched_by": "ORDER_CODE",
  "reason": null,
  "orders": [
    { "order_code": "JBL-20261208-003", "order_status": "PROCESSING", "payment_status": "UNPAID", "created_at": "2026-12-08T03:00:00.000Z" }
  ]
}
```

Pencarian dengan nama plus verifikasi sekunder (misal 4 digit terakhir nomor HP) belum didukung karena `server_action` FastAPI belum membawa field verifikasi; menunggu kesepakatan kontrak dengan `ai-service`.

## 5. Catatan

- `created_by` (order), `recorded_by` (transaksi), dan `requested_by` (log `POST /ai/parse-whatsapp`) diisi otomatis dari pengguna yang login. Log `POST /chat` publik tetap `null`.
- `JWT_SECRET` wajib diisi (minimal 32 karakter). Atribut cookie sesi diatur lewat `AUTH_COOKIE_NAME`, `AUTH_COOKIE_SAMESITE`, `AUTH_COOKIE_SECURE`, dan `AUTH_COOKIE_DOMAIN` (lihat `backend/.env.example`).
- Alamat tautan nota memakai `PUBLIC_WEB_URL` (default sama dengan `CLIENT_ORIGIN`); nama usaha di nota memakai `BUSINESS_NAME`.
- Timeout Express → FastAPI default 2000 ms (`FASTAPI_TIMEOUT_MS`).
