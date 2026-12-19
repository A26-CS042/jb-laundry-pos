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
| `403` | Peran tidak berhak (misal `STAFF` membuka dasbor atau memakai `allow_unpaid_completion`), login ke akun nonaktif, atau `Origin` request bercookie tidak terdaftar |
| `404` | Pesanan tidak ditemukan |
| `409` | Pesanan sudah lunas / dibatalkan, perubahan status bertentangan dengan status atau pembayaran saat ini, atau bentrok dengan kasir lain (coba lagi) |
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
| `order_status` | `RECEIVED`, `PROCESSING`, `READY`, `COMPLETED`, `CANCELLED` (transisi: lihat `PATCH /orders/:id/status`) |
| `payment_status` | `UNPAID`, `PAID` |
| `payment_method` | `CASH`, `QRIS`, `BCA_TRANSFER` |
| `estimate_source` | `SLA`, `MODEL`, atau `null` (order tanpa estimasi tersimpan) |

## 3. Rumus tagihan (dihitung di backend)

Tarif diambil dari tabel `services`, aturan pembulatan dari tabel `settings` (`price_rounding_mode` = `NEAREST`/`FLOOR`, `price_rounding_unit` = `1000`). Default: dibulatkan ke Rp1.000 terdekat (Rp24.500 → Rp25.000).

| `clothing_type` | Rumus `total_price` |
| --- | --- |
| `BIASA` | `round(weight_kg × tarif_laundry) + biaya flat layanan tambahan` |
| `BIASA` + `laundry_type = KHUSUS` | `round(weight_kg × tarif_setrika)` (wajib `SETRIKA` / `SETRIKA_EXPRESS` / `SETRIKA_KILAT`) |
| `BIASA` + `REGULER` + `LAINNYA` | `round(weight_kg × tarif_cuci_saja)` (mengikuti `ADDITIONAL_SERVICE:LAINNYA`, default Rp5.000/kg, SLA 48 jam) |
| `SATUAN` | `satuan_price` (input manual kasir) |
| `BIASA_SATUAN` | biaya kiloan `BIASA` + `satuan_price` |

Biaya flat per nota hanya untuk layanan tambahan ber-`pricing_unit = PER_ORDER` (saat ini `TREATMENT` +Rp10.000). Varian setrika di luar `KHUSUS` hanya label dan tidak menambah biaya, sesuai rumus Project Hub. Untuk `SATUAN`, `additional_service` hanya label; nominal sudah termasuk di `satuan_price`. Pembulatan kiloan di backend dan pratinjau kasir menggunakan mode `NEAREST` (half-up: Rp24.500 → Rp25.000) atau `FLOOR` sesuai tabel `settings`.

Frontend boleh menampilkan pratinjau harga memakai `GET /services`, tetapi nilai yang tersimpan selalu hasil hitungan backend.

## 4. Endpoint

### Autentikasi & hak akses

Login menghasilkan JWT (HS256) yang dipasang sebagai cookie `HttpOnly` (nama default `jbl_session`). Frontend web cukup mengirim request dengan `withCredentials: true`; klien non-browser boleh memakai header `Authorization: Bearer <access_token>`. Bila keduanya ada, cookie yang dipakai. Peran dan status aktif dibaca ulang dari database di setiap request, sehingga akun yang dinonaktifkan atau diturunkan perannya langsung kehilangan akses walau tokennya belum kedaluwarsa.

| Akses | Endpoint |
| --- | --- |
| Publik | `GET /health`, `GET /health/ready`, `GET /services`, `GET /orders/track/:code`, `GET /orders/:id/receipt`, `POST /pickups`, `POST /chat`, `GET /chat/sessions/:sessionId`, `PATCH /chat/sessions/:sessionId/read`, `PATCH /chat/sessions/:sessionId/name`, `POST /auth/login`, `POST /auth/logout` |
| Kasir (`STAFF` & `OWNER`) | `GET /auth/me`, `GET /settings`, `POST /orders`, `GET /orders`, `GET /orders/:id`, `PATCH /orders/:id/status`, `GET /orders/:id/whatsapp-link`, `GET /transactions`, `POST /transactions`, `GET /pickups`, `PATCH /pickups/:id/status`, `DELETE /pickups/:id`, `GET /chat-inbox`, `POST /chat-inbox/:sessionId/reply`, `PATCH /chat-inbox/:sessionId`, `POST /ai/parse-whatsapp`, `POST /ai/draft-message`, `GET /customers`, `GET /customers/:phone/churn-risk` |
| Pemilik (`OWNER`) | `GET /services?include_inactive=true`, `PATCH /services/:id`, `PATCH /settings`, `GET /dashboard/*`, `GET /reports/cash`, `POST /ai/predict-churn`, `GET /customers/churn-risk` |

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

### `GET /health` & `GET /health/ready` (publik, bebas rate limiter)

- `GET /api/v1/health`: probe liveness cepat tanpa menyentuh database.
- `GET /api/v1/health/ready`: probe readiness ke PostgreSQL (`SELECT 1`, timeout 3000 ms) yang mengembalikan HTTP `200` (`status: "ready"`) atau `503` (`status: "unavailable"`) tanpa membocorkan detail koneksi/SQL. Mendukung query opsional `?check_ai=true` untuk memeriksa kesiapan microservice FastAPI (`/health`, timeout 1500 ms); bila DB sehat namun AI mati, mengembalikan `200` dengan `status: "degraded"`.

Header `X-Request-Id` diterima bila sesuai pola `^[a-zA-Z0-9._-]{8,64}$` (atau dibuat otomatis memakai UUID v4), dipantulkan pada response header `X-Request-Id`, dicatat di log request, dan diteruskan ke FastAPI via `AsyncLocalStorage`.

### `GET /services`

Katalog tarif aktif dan aturan pembulatan. Mendukung query opsional `?include_inactive=true` khusus akun `OWNER` (`403` jika diakses publik atau `STAFF`) untuk melihat layanan yang sedang dinonaktifkan agar dapat diaktifkan kembali.

```json
{
  "status": "success",
  "data": {
    "laundry_types": [
      {
        "id": "uuid",
        "dimension": "LAUNDRY_TYPE",
        "code": "REGULER",
        "name": "Cuci Komplit Reguler",
        "pricing_unit": "PER_KG",
        "price": 7000,
        "default_duration_hours": 72,
        "is_active": true
      }
    ],
    "additional_services": [
      {
        "id": "uuid",
        "dimension": "ADDITIONAL_SERVICE",
        "code": "TREATMENT",
        "name": "Treatment Noda / Khusus",
        "pricing_unit": "PER_ORDER",
        "price": 10000,
        "default_duration_hours": null,
        "is_active": true
      }
    ],
    "rounding": { "mode": "NEAREST", "unit": 1000 }
  }
}
```

### `PATCH /services/:id` (`OWNER`)

Memperbarui tarif, nama tampil, SLA, atau status aktif layanan berdasarkan UUID. Tidak tersedia endpoint `POST /services` atau `DELETE /services/:id` karena 10 kombinasi dimensi/kode sudah ter-seed sesuai enum kontrak POS dan analitik. Perubahan tarif tidak memengaruhi nilai nota order yang sudah terbit (snapshot disimpan di tabel `orders`).

| Field | Tipe | Aturan |
| --- | --- | --- |
| `name` | string | opsional, trim, 3–100 karakter |
| `price` | integer | opsional; terkunci `0` untuk `LAUNDRY_TYPE:KHUSUS` dan `ADDITIONAL_SERVICE:TIDAK_ADA`; `500..500000` untuk `PER_KG` berbayar (termasuk `ADDITIONAL_SERVICE:LAINNYA` = Cuci Kering / Cuci Saja); `0..1000000` untuk `PER_ORDER` (`TREATMENT`) |
| `default_duration_hours` | integer \| null | opsional; `1..720` jam atau `null` |
| `is_active` | boolean | opsional; `LAUNDRY_TYPE:REGULER`, `LAUNDRY_TYPE:KHUSUS`, `ADDITIONAL_SERVICE:TIDAK_ADA`, dan `ADDITIONAL_SERVICE:LAINNYA` dilarang bernilai `false` |

Minimal satu field wajib dikirim (`400` bila kosong atau `:id` bukan UUID; `404` bila layanan tidak ditemukan; `422` bila melanggar guard struktural/rentang tarif).

### `GET /settings` (`STAFF` & `OWNER`)

Membaca pengaturan pembulatan harga aktif dari tabel `settings` (respons dengan `Cache-Control: no-store`):

```json
{
  "status": "success",
  "data": {
    "price_rounding_mode": "NEAREST",
    "price_rounding_unit": 1000
  }
}
```

### `PATCH /settings` (`OWNER`)

Memperbarui pengaturan pembulatan harga secara atomik via `prisma.$transaction`. Body hanya menerima strict allowlist berikut (minimal satu field wajib diisi):

| Field | Tipe | Aturan |
| --- | --- | --- |
| `price_rounding_mode` | string | opsional, salah satu dari `'NEAREST'` atau `'FLOOR'` |
| `price_rounding_unit` | integer | opsional, salah satu dari `1`, `100`, `500`, atau `1000` |

### `POST /orders`

| Field | Tipe | Aturan |
| --- | --- | --- |
| `customer_name` | string | wajib, 2–100 karakter |
| `customer_phone` | string | wajib, `08…` / `62…` / `+62…`; disimpan dalam format `08…` |
| `pickup_address` | string \| null | opsional, maks 255 |
| `order_source` | enum | default `WALK_IN` |
| `clothing_type` | enum | wajib |
| `laundry_type` | enum | wajib |
| `additional_service` | enum | default `TIDAK_ADA`; wajib varian setrika bila `laundry_type = KHUSUS` |
| `weight_kg` | number | `BIASA`/`BIASA_SATUAN`: wajib `> 0`, maks 50, 2 desimal. `SATUAN`: `0` atau dikosongkan |
| `satuan_price` | integer | `SATUAN`/`BIASA_SATUAN`: wajib `> 0`. `BIASA`: `0` atau dikosongkan |
| `notes` | string \| null | opsional, maks 500 |
| `raw_whatsapp_text`, `ai_intent_result`, `ai_extracted_metadata` | — | opsional, diisi dari parser WA atau rincian item satuan (`satuan_items` & `dry_clean_items`: `id`, `name`, `quantity`, `unit_price`, `subtotal`, opsional `size` `K`/`B`/`J`, `sprei_type` `BIASA`/`RAMPLE`, dan `pillowcase_count >= 0` tanpa batas maksimum) |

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
    "tracking_code": "JBL7K9M2",
    "customer_name": "Pelanggan Demo 1",
    "customer_phone": "081200000001",
    "clothing_type": "BIASA",
    "laundry_type": "REGULER",
    "additional_service": "TREATMENT",
    "weight_kg": 3.5,
    "price_per_kg": 7000,
    "kiloan_subtotal": 25000,
    "additional_fee": 10000,
    "satuan_price": 0,
    "total_price": 35000,
    "estimated_completion_at": "2026-11-30T03:00:00.000Z",
    "estimate_source": "SLA",
    "order_status": "RECEIVED",
    "status_reason": null,
    "payment_status": "UNPAID",
    "amount_paid": 0,
    "amount_due": 35000,
    "created_by": "uuid",
    "created_at": "2026-11-27T03:00:00.000Z"
  }
}
```

`price_per_kg`, `kiloan_subtotal`, `additional_fee`, dan `satuan_price` adalah snapshot saat order dibuat; perubahan tarif berikutnya tidak mengubah nota lama. `order_code` berurutan per tanggal WIB untuk pencatatan kasir, sedangkan `tracking_code` berisi 8 karakter acak (`JBL` + 5 karakter dari alfabet 32 karakter bebas ambigu tanpa `0/O/1/I`) untuk pelacakan status publik.

`estimated_completion_at` juga di-snapshot saat order dibuat dari SLA tarif (`default_duration_hours`; `KHUSUS` memakai SLA varian setrika) dengan `estimate_source = "SLA"`, jadi SLA yang diedit kemudian tidak menggeser estimasi nota lama. Bila tarif belum punya SLA, keduanya `null`. `customer_phone` selalu disimpan dalam format `08…` (`+62812…`, `62812…`, dan `0062812…` menjadi `0812…`).

### `GET /orders`

| Query | Aturan |
| --- | --- |
| `page` | default 1 |
| `limit` | default 20, maks 100 |
| `order_status`, `payment_status`, `order_source` | enum, opsional |
| `q` | opsional, maks 100 karakter. Dicari di `order_code` (kode utuh boleh diawali `#`, huruf kecil, atau berspasi; potongan kode juga cocok), `tracking_code` (kode lacak 8 karakter `JBLXXXXX`, boleh diawali `#` atau huruf kecil), `customer_name` (sebagian, tidak peka huruf besar/kecil), dan `customer_phone` (minimal 4 digit; ketikan `62…`/`+62…` ikut dicocokkan ke format `08…`) |
| `from`, `to` | opsional, `YYYY-MM-DD` WIB berdasarkan tanggal order dibuat. Maks 366 hari; `to` sebelum `from` ditolak `400`. Hanya `to` → `from` = 30 hari sebelumnya; hanya `from` → `to` = hari ini |
| `sort_by` | `created_at` (default), `estimated_completion_at` (order tanpa estimasi selalu di akhir), `total_price` |
| `sort_order` | `desc` (default) atau `asc` |

Tanpa `q`/`from`/`to`/`sort_*`, perilakunya sama seperti sebelumnya (terbaru dulu). `meta` selalu `{ page, limit, total, total_pages }`. Saat kosong: `data: []`, `meta.total: 0`. Tanda `#` di query string wajib di-encode (`%23`); `params` Axios melakukannya otomatis.

```json
{ "status": "success", "data": [ { "…": "ringkasan order + amount_paid + amount_due" } ], "meta": { "page": 1, "limit": 20, "total": 0, "total_pages": 0 } }
```

### `GET /orders/:id`

`:id` = UUID order. Mengembalikan field yang sama dengan `POST /orders` ditambah `transactions` (urut `paid_at`). `404` bila tidak ada.

### `PATCH /orders/:id/status`

Mengubah status pesanan dari layar kasir (`STAFF` & `OWNER`).

| Field | Tipe | Aturan |
| --- | --- | --- |
| `order_status` | enum | wajib, status tujuan |
| `allow_unpaid_completion` | boolean | opsional, default `false`; hanya `OWNER` yang boleh memakainya untuk menyelesaikan pesanan belum lunas |
| `reason` | string \| null | opsional, maks 255; disimpan (di-trim) di `status_reason` |

| Dari | Boleh ke |
| --- | --- |
| `RECEIVED` | `PROCESSING`, `READY`, `CANCELLED` |
| `PROCESSING` | `RECEIVED`, `READY`, `COMPLETED`, `CANCELLED` |
| `READY` | `PROCESSING`, `COMPLETED`, `CANCELLED` |
| `COMPLETED`, `CANCELLED` | — (final) |

- Mundur satu langkah (`READY` → `PROCESSING`, `PROCESSING` → `RECEIVED`) dipakai untuk membatalkan salah klik.
- Status tujuan sama dengan status sekarang adalah no-op `200` dengan `meta.changed: false`, termasuk untuk status final, sehingga klik ganda aman. Tidak ada data yang ditulis.
- `CANCELLED` ditolak `409` bila pesanan sudah menerima pembayaran (`amount_paid > 0`), karena belum ada pencatatan refund.
- `COMPLETED` wajib `payment_status = PAID` (`409` bila belum lunas). `OWNER` boleh memaksa dengan `allow_unpaid_completion: true`; `STAFF` yang mengirim flag itu untuk pesanan belum lunas mendapat `403`.
- `status_reason` berisi alasan perubahan status terakhir; transisi tanpa `reason` mengosongkannya (`null`).
- Pembatalan dan pembayaran (`POST /transactions`) pada pesanan yang sama tidak bisa sama-sama berhasil bila terjadi bersamaan; yang kalah mendapat `409`.

Contoh request:

```json
{ "order_status": "CANCELLED", "reason": "Pelanggan membatalkan pesanan" }
```

Respons `200`:

```json
{
  "status": "success",
  "message": "Status pesanan JBL-20261127-001 diperbarui dari RECEIVED ke CANCELLED.",
  "data": {
    "id": "uuid",
    "order_code": "JBL-20261127-001",
    "order_status": "CANCELLED",
    "status_reason": "Pelanggan membatalkan pesanan",
    "payment_status": "UNPAID",
    "amount_paid": 0,
    "amount_due": 35000,
    "…": "field ringkasan order lain seperti POST /orders"
  },
  "meta": { "changed": true, "previous_status": "RECEIVED" }
}
```

Penolakan: `400` ID/body tidak valid, `401` belum login, `403` `STAFF` memakai `allow_unpaid_completion`, `404` pesanan tidak ada, `409` status sudah final, transisi tidak ada di tabel (dengan `errors[0].field = "order_status"` berisi daftar tujuan yang diizinkan), pembatalan pesanan yang sudah dibayar, penyelesaian pesanan belum lunas, atau bentrok dengan kasir lain (coba lagi).

### `GET /transactions` (`STAFF` & `OWNER`)

Ledger pembayaran terpaginasi untuk memeriksa riwayat kas masuk (`Cache-Control: no-store`), diurutkan `paid_at DESC, created_at DESC`.

Query opsional:
- `page` (default `1`), `limit` (default `20`, maks `100`)
- `from`, `to` (`YYYY-MM-DD` WIB pada `paid_at`, rentang maks 366 hari)
- `payment_method` (`CASH`, `QRIS`, `BCA_TRANSFER`), `order_id` (UUID), `recorded_by` (UUID)
- `q` (pencarian teks di `order_code`, `customer_name`, atau `notes`, maks 100 karakter)
- `include_cancelled` (boolean, default `false` — menyembunyikan transaksi dari order `CANCELLED`)

Setiap item mengembalikan transaksi beserta ringkasan `order` (`id`, `order_code`, `tracking_code`, `customer_name`, `order_status`, `payment_status`, `total_price`) dan `recorder` (`id`, `name`, `role`), serta `meta: { page, limit, total, total_pages, total_amount }` (`total_amount` menjumlahkan seluruh item yang cocok di semua halaman).

### `POST /transactions`

Header opsional: `Idempotency-Key` (`^[A-Za-z0-9_-]{8,100}$`, diizinkan di CORS `allowedHeaders`; `400` bila diisi namun format tidak valid).

| Field | Tipe | Aturan |
| --- | --- | --- |
| `order_id` | UUID | wajib |
| `payment_method` | enum | wajib: `CASH`, `QRIS`, `BCA_TRANSFER` |
| `amount` | integer | wajib `> 0`, tidak boleh melebihi sisa tagihan |
| `notes` | string \| null | opsional, maks 255 |

Pembayaran boleh dicicil. Order berubah menjadi `PAID` saat total pembayaran = `total_price`. Kembalian tunai tidak dicatat; kirim nominal tagihan, bukan uang yang diterima. Bila `Idempotency-Key` sudah pernah dipakai untuk `(order_id, payment_method, amount)` yang identik (termasuk saat retry sekuensial atau race condition `P2002`), server mengembalikan `200 OK` dengan header `Idempotency-Replayed: true` (diekspos via CORS `exposedHeaders`) dan payload transaksi yang sama tanpa mencatat pembayaran ganda; bila payload berbeda, server mengembalikan `409 Conflict`.

Respons `201` (atau `200` bila replayed):

```json
{
  "status": "success",
  "message": "Pembayaran tercatat. Pesanan JBL-20261127-001 lunas.",
  "data": {
    "transaction": { "id": "uuid", "order_id": "uuid", "payment_method": "CASH", "amount": 35000, "idempotency_key": null, "paid_at": "…" },
    "order": { "id": "uuid", "order_code": "JBL-20261127-001", "total_price": 35000, "amount_paid": 35000, "amount_due": 0, "payment_status": "PAID" }
  }
}
```

Penolakan: `400` jika payload atau `Idempotency-Key` tidak valid, `409` bila order sudah lunas/dibatalkan atau `Idempotency-Key` bentrok dengan payload berbeda, `422` bila `amount` melebihi sisa tagihan.

### `GET /orders/track/:code` (publik)

Pelacakan status cucian dan rincian layanan/tagihan untuk halaman utama pelanggan (`chatRateLimiter`, header `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`). `:code` **hanya** menerima kode lacak 8 karakter `JBLXXXXX` (contoh: `JBL7K9M2`; toleransi spasi/`-` setelah `JBL`, `#`, dan huruf kecil) atau UUID order. Kode nota sekuensial (`JBL-YYYYMMDD-NNN`), kode parsial, atau nama pelanggan ditolak `400`; pesanan tidak ada mengembalikan `404`.

- `matched_by: "TRACKING_CODE"`: **bebas PII** — tidak memuat `id`, `receipt_url`, `customer_name`, `customer_phone`, `pickup_address`, maupun `notes`.
- `matched_by: "ORDER_ID"`: pemegang UUID mendapat `id` dan `receipt_url` (tanpa data pribadi lain).
- Jika `estimated_completion_at` di database `null`, dihitung memakai fallback SLA tabel `services`.

```json
{
  "status": "success",
  "data": {
    "matched_by": "TRACKING_CODE",
    "order_code": "JBL-20261212-001",
    "tracking_code": "JBL7K9M2",
    "order_status": "READY",
    "order_source": "WHATSAPP",
    "status_reason": null,
    "payment_status": "PAID",
    "created_at": "2026-12-12T03:00:00.000Z",
    "estimated_completion_at": "2026-12-15T03:00:00.000Z",
    "service": {
      "clothing_type": "BIASA_SATUAN",
      "laundry_type": "REGULER",
      "laundry_type_name": "Cuci Komplit Reguler",
      "additional_service": "TREATMENT",
      "additional_service_name": "Treatment Noda / Khusus",
      "weight_kg": 3.5
    },
    "pricing": { "price_per_kg": 7000, "kiloan_subtotal": 25000, "additional_fee": 10000, "satuan_price": 45000, "satuan_items": [], "dry_clean_items": [], "total_price": 80000 },
    "payment": { "status": "PAID", "amount_paid": 80000, "amount_due": 0, "methods": ["CASH", "QRIS"] }
  }
}
```

### `GET /orders/:id/receipt` (publik)

Data nota digital untuk halaman `/nota/:orderId`. Dapat dibuka siapa pun yang memegang tautan (ID order berupa UUID acak), jadi hanya memuat data yang wajar tercetak di nota: nomor HP disamarkan, alamat jemput, catatan, dan data chat/AI tidak ikut. Respons diberi header `Cache-Control: no-store` dan `X-Robots-Tag: noindex, nofollow`.

```json
{
  "status": "success",
  "data": {
    "id": "uuid",
    "order_code": "JBL-20261127-001",
    "tracking_code": "JBL7K9M2",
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
    "pricing": { "price_per_kg": 7000, "kiloan_subtotal": 25000, "additional_fee": 10000, "satuan_price": 0, "satuan_items": [], "dry_clean_items": [], "total_price": 35000 },
    "payment": { "status": "UNPAID", "amount_paid": 0, "amount_due": 35000, "methods": [], "last_paid_at": null },
    "estimated_completion": { "at": "2026-11-30T03:00:00.000Z", "source": "SLA" },
    "receipt_url": "http://localhost:5173/nota/uuid"
  }
}
```

`estimated_completion.source` mengikuti `estimate_source` order: `SLA` untuk snapshot SLA tarif saat order dibuat (Reguler 72 jam, Express 24, Kilat 12), `MODEL` untuk prediksi DS. Order lama yang belum punya snapshot tetap dihitung dari `default_duration_hours` tarif saat ini (`SLA`), sedangkan estimasi lama tanpa sumber dianggap `MODEL`. `null` bila belum ada estimasi (misal `KHUSUS` yang durasinya belum diisi). `404` bila ID tidak ditemukan.

### `GET /orders/:id/whatsapp-link` (kasir)

Tautan `wa.me` siap buka untuk tombol "Kirim WhatsApp" di layar kasir. Memuat nomor lengkap pelanggan, jadi hanya bisa diakses `STAFF` & `OWNER`.

```json
{
  "status": "success",
  "data": {
    "order_id": "uuid",
    "order_code": "JBL-20261127-001",
    "tracking_code": "JBL7K9M2",
    "wa_number": "6281200000001",
    "text": "Halo Kak Pelanggan Demo 1,\nterima kasih sudah mempercayakan cucian ke JB Laundry.\n\nNo. Nota: JBL-20261127-001\nKode Lacak: JBL7K9M2\nLayanan: Cuci Komplit Reguler (3,5 kg)\nTambahan: Treatment Noda / Khusus\nTotal: Rp35.000\nPembayaran: Belum dibayar\nEstimasi selesai: Senin, 30 November 2026 pukul 10.00 WIB\n\nNota digital: http://localhost:5173/nota/uuid",
    "url": "https://wa.me/6281200000001?text=Halo%20Kak%20...",
    "receipt_url": "http://localhost:5173/nota/uuid"
  }
}
```

Nomor `08…`/`+62…`/`62…`/`0062…` dinormalisasi ke `62…`. Teks pesan tidak memuat nomor HP, alamat, maupun catatan internal, dan seluruhnya di-encode di parameter `text`. Bila order memiliki rincian `satuan_items` atau `dry_clean_items` di `ai_extracted_metadata`, baris `Rincian satuan:` / `Rincian dry clean:` ikut disisipkan sebelum `Total`. `422` bila nomor tidak bisa dipakai untuk wa.me.

Teks menyesuaikan `order_status`. `RECEIVED` tanpa baris status (sama persis seperti contoh di atas). Status lain menambah baris setelah `Pembayaran`:

| `order_status` | Baris tambahan | Baris `Estimasi selesai` |
| --- | --- | --- |
| `RECEIVED` | — | ditampilkan |
| `PROCESSING` | `Status pesanan: Sedang diproses` | ditampilkan |
| `READY` | `Status pesanan: Siap diambil` (walk-in) / `Siap diantar` (`order_source = WHATSAPP`) | dihapus |
| `COMPLETED` | `Status pesanan: Selesai` | dihapus |
| `CANCELLED` | `Status pesanan: Dibatalkan` | dihapus |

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
    "orders": { "count": 2, "total_weight_kg": 5, "total_billed": 41000, "outstanding": 0, "unpaid_count": 0 }
  }
}
```

`outstanding` = sisa tagihan order periode ini (termasuk pembayaran yang masuk setelah periode); `unpaid_count` = jumlah nota non-batal pada periode terpilih yang masih berstatus `UNPAID`.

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

#### `GET /dashboard/load-projection?date&days`

Default (tanpa `date`): memproyeksikan **7 hari ke depan** dimulai besok (`n_days = 7`, bisa diubah lewat query opsional `days=1..7`) dengan `as_of = hari ini`. Jika `date` disertakan dalam rentang 1–7 hari ke depan, `n_days` minimal mengikuti horizon `date` (`days` opsional untuk memperpanjang hingga 7). Jika riwayat 21 hari di PostgreSQL masih kosong, backend **tidak** memanggil FastAPI agar tidak memakai dataset bawaan (`default_csv`), dan bila FastAPI mengembalikan `data_source = "default_csv"` tetap ditolak ke fallback baseline rata-rata 4 hari yang sama sebelumnya (atau `null` bila belum ada riwayat).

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

### Pelanggan & risiko churn (`/customers/...`)

Pelanggan diidentifikasi dari `customer_phone` kanonik `08…`; satu nomor = satu pelanggan walau namanya diketik berbeda di tiap nota (nama yang ditampilkan diambil dari order terbaru). Hanya order non-`CANCELLED` yang dihitung. Semua respons memakai `Cache-Control: no-store` karena memuat nomor HP lengkap. Tiap pelanggan membawa `customer_phone` (`08…`), `customer_phone_masked` (`0812****0001`), dan `wa_number` (`62…`, siap untuk `https://wa.me/<wa_number>`; `null` bila nomor tidak valid).

#### 11 fitur RFM (`rfm`)

Dihitung otomatis dari PostgreSQL dengan rumus yang identik dengan data latih model churn DS (`ChurnFeaturePreprocessor` di `ai-service`). Tanggal kunjungan = tanggal `created_at` menurut kalender WIB (`BUSINESS_TIMEZONE`); `as_of` = tanggal hari ini (WIB). Pembulatan mengikuti pandas `round()` (nilai tepat di tengah dibulatkan ke genap).

| Fitur | Rumus |
| --- | --- |
| `frequency` | Jumlah order |
| `total_belanja_rp` | Jumlah `total_price` |
| `rata_belanja_rp` | `total_belanja_rp / frequency`, dibulatkan ke rupiah |
| `total_berat_kg` | Jumlah `weight_kg` (2 desimal) |
| `rata_berat_kg` | `total_berat_kg / frequency` (2 desimal); order `SATUAN` (0 kg) ikut dihitung |
| `rasio_express_kilat` | Proporsi order `laundry_type` `EXPRESS`/`KILAT` (3 desimal); `KHUSUS` + `SETRIKA_EXPRESS`/`SETRIKA_KILAT` tidak termasuk |
| `rasio_satuan` | Proporsi order `clothing_type` `SATUAN`/`BIASA_SATUAN` (3 desimal) |
| `freq_layanan_tambahan` | Jumlah order dengan `additional_service` selain `TIDAK_ADA` |
| `rata_jeda_hari` | `-1.0` bila baru datang di 1 tanggal (termasuk 2 order di hari yang sama); selain itu `tenure_hari / (jumlah tanggal kunjungan unik − 1)` (1 desimal) |
| `recency_hari` | Hari dari kunjungan terakhir sampai `as_of` |
| `tenure_hari` | Hari dari kunjungan pertama sampai kunjungan terakhir |

`prediction` = `{ is_churn, churn_probability, risk_level, recommended_action, is_fallback }` dari `POST /api/v1/predict-churn` FastAPI. Bila FastAPI gagal/timeout, `is_fallback: true` dan nilainya dari heuristik lokal (`recency_hari ≥ 30`, atau `≥ 21` dengan `frequency ≤ 2` → `HIGH`; `≥ 14` → `MEDIUM`; selain itu `LOW`).

#### `GET /customers` (kasir)

Direktori pelanggan, murni SQL (tanpa panggilan model).

| Query | Aturan |
| --- | --- |
| `page` | default 1 |
| `limit` | default 20, maks 100 |
| `search` | opsional, maks 100 karakter. Dicocokkan ke semua ejaan nama yang pernah tercatat untuk nomor tersebut (sebagian, tidak peka huruf besar/kecil) dan ke `customer_phone` (minimal 4 digit; ketikan `62…`/`+62…` ikut dicocokkan ke format `08…`). `%` dan `_` dicari sebagai karakter biasa |
| `sort_by` | `last_order_at` (default), `total_spent`, `order_count` |
| `sort_order` | `desc` (default) atau `asc` |

```json
{
  "status": "success",
  "message": "Direktori pelanggan berhasil dimuat.",
  "data": [
    {
      "customer_phone": "081200000001",
      "customer_phone_masked": "0812****0001",
      "wa_number": "6281200000001",
      "customer_name": "Pelanggan Demo 1",
      "order_count": 2,
      "total_spent": 51000,
      "first_order_at": "2026-11-30T03:00:00.000Z",
      "last_order_at": "2026-12-08T03:00:00.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 1, "total_pages": 1 }
}
```

Saat kosong: `data: []`, `meta.total: 0`.

#### `GET /customers/:phone/churn-risk` (kasir)

Untuk indikator risiko churn di layar Kasir POS. `:phone` boleh `08…`, `62…`, atau `+62…` (encode `+` menjadi `%2B`; `encodeURIComponent` melakukannya otomatis) dan dinormalkan ke `08…`. Satu query SQL + satu panggilan FastAPI (timeout `FASTAPI_TIMEOUT_MS`). Format nomor tidak valid → `400`.

```json
{
  "status": "success",
  "message": "Prediksi risiko churn pelanggan berhasil dihitung.",
  "data": {
    "customer_phone": "081200000001",
    "customer_phone_masked": "0812****0001",
    "wa_number": "6281200000001",
    "customer_name": "Pelanggan Demo 1",
    "order_count": 4,
    "first_order_at": "2026-11-19T02:00:00.000Z",
    "last_order_at": "2026-12-05T03:00:00.000Z",
    "is_new_customer": false,
    "rfm": {
      "frequency": 4, "total_belanja_rp": 133500, "rata_belanja_rp": 33375,
      "total_berat_kg": 10, "rata_berat_kg": 2.5, "rasio_express_kilat": 0.25, "rasio_satuan": 0.25,
      "freq_layanan_tambahan": 2, "rata_jeda_hari": 8, "recency_hari": 4, "tenure_hari": 16
    },
    "prediction": {
      "is_churn": false, "churn_probability": 0.2, "risk_level": "LOW",
      "recommended_action": "…",
      "is_fallback": false
    }
  },
  "meta": { "as_of": "2026-12-09", "is_fallback": false }
}
```

Pelanggan baru (belum punya order non-`CANCELLED`) tetap `200` tanpa memanggil FastAPI: `is_new_customer: true`, `customer_name`, `first_order_at`, `last_order_at`, `rfm`, dan `prediction` bernilai `null`, `order_count: 0`.

#### `GET /customers/churn-risk` (pemilik)

Daftar prioritas retensi untuk Dasbor Pemilik.

| Query | Aturan |
| --- | --- |
| `limit` | default 10, maks 20 |
| `min_recency_days` | default 0, maks 3650. Hanya pelanggan yang tidak datang minimal sekian hari |
| `risk_level` | opsional, `HIGH` / `MEDIUM` / `LOW` |

Alur: ambil maksimal 20 kandidat dari PostgreSQL (urut `recency_hari` terbesar, lalu `total_belanja_rp` terbesar), evaluasi ke FastAPI 5 sekaligus dengan anggaran waktu total 4500 ms, saring `risk_level`, lalu potong ke `limit`. Begitu satu panggilan FastAPI gagal/timeout, kandidat yang belum selesai langsung memakai heuristik fallback (tidak menunggu), sehingga respons tetap cepat saat FastAPI offline. Urutan `data` mengikuti urutan prioritas kandidat.

```json
{
  "status": "success",
  "message": "Daftar prioritas retensi pelanggan berhasil dimuat.",
  "data": [
    {
      "customer_phone": "081200000025",
      "customer_phone_masked": "0812****0025",
      "wa_number": "6281200000025",
      "customer_name": "Pelanggan Demo 25",
      "order_count": 1,
      "first_order_at": "2026-11-14T03:00:00.000Z",
      "last_order_at": "2026-11-14T03:00:00.000Z",
      "rfm": { "frequency": 1, "…": "11 fitur" },
      "prediction": { "is_churn": true, "churn_probability": 0.82, "risk_level": "HIGH", "recommended_action": "…", "is_fallback": false }
    }
  ],
  "meta": {
    "as_of": "2026-12-09",
    "timezone": "Asia/Jakarta",
    "limit": 10,
    "min_recency_days": 0,
    "risk_level": null,
    "total_candidates": 25,
    "evaluated_candidates": 20,
    "fallback_count": 0,
    "deadline_exceeded": false,
    "circuit_open": false,
    "is_fallback": false
  }
}
```

| `meta` | Arti |
| --- | --- |
| `total_candidates` | Jumlah pelanggan di database yang memenuhi `min_recency_days` |
| `evaluated_candidates` | Jumlah kandidat yang dievaluasi (maks 20) |
| `fallback_count` | Kandidat yang memakai heuristik fallback |
| `circuit_open` | `true` bila FastAPI gagal/timeout sehingga sisa kandidat langsung memakai fallback |
| `deadline_exceeded` | `true` bila anggaran 4500 ms habis sebelum semua kandidat selesai |
| `is_fallback` | `true` bila `fallback_count > 0` |

Tanpa pelanggan yang cocok: `200`, `data: []`, `total_candidates: 0`. `STAFF` → `403`.

### `POST /ai/parse-whatsapp`

Menerima `{ "raw_chat_text": "…" }`, memvalidasi dengan Joi (minimal 3 karakter), lalu meneruskan ke `POST /api/v1/parse-chat` FastAPI dan mencatat hasilnya ke `ai_parsing_logs`. Format entitas sudah selaras dengan model 3-dimensi DS (`clothing_type`, `laundry_type`, `additional_service`, `service_name`, `estimated_weight_kg`, `pickup_address`, `notes`, `needs_manual_review`) serta 5 intent (`PEMESANAN`, `TANYA_STATUS`, `TANYA_TARIF`, `KELUHAN`, `OUT_OF_DOMAIN`).

### `POST /ai/draft-message` (`STAFF` & `OWNER`, `Cache-Control: no-store`)

Generator draf pesan WhatsApp kontekstual (zero-emoji) dengan timeout khusus LLM `FASTAPI_LLM_TIMEOUT_MS` (default `6000` ms, di-clamp maksimal `7000` ms tanpa auto-retry). Mendukung 3 mode:

1. **Berbasis `order_id` (`ORDER_CONFIRMATION` default | `READY_PICKUP` | `PAYMENT_REMINDER`):** auto-hydrate data order, `receipt_url`, dan `wa_number` dari PostgreSQL. Untuk `ORDER_CONFIRMATION`, memanggil FastAPI `/api/v1/draft-message`, menyisipkan `receipt_url`, dan fallback ke `buildWhatsAppText(receipt)` bila FastAPI offline/timeout (`source: "FALLBACK_RECEIPT"`). Untuk `READY_PICKUP` / `PAYMENT_REMINDER`, menyusun template lokal berbasis `amount_due` dan `receipt_url` (`source: "LOCAL_TEMPLATE"`).
2. **Retensi Pelanggan (`context: "CHURN_WINBACK"`):** menerima `customer_phone` dan/atau `customer_name` (serta `recency_hari` opsional). Bila `customer_phone` dikirim, nama terbaru dan `recency_hari` di-hydrate dari order non-`CANCELLED` terakhir di database.
3. **Mode Manual (`ORDER_CONFIRMATION` tanpa `order_id`):** menerima `customer_name`, `service_name`, `total_price`, `estimated_completion`, `payment_status` (`LUNAS` / `BELUM_LUNAS`), serta opsional `order_code` & `customer_phone`, dengan fallback template lokal terstruktur zero-emoji bila FastAPI offline.

Respons `200`:

```json
{
  "status": "success",
  "data": {
    "context": "ORDER_CONFIRMATION",
    "order_id": "uuid",
    "order_code": "JBL-20261215-001",
    "draft_text": "…",
    "wa_link": "https://wa.me/62812…",
    "receipt_url": "https://…/nota/uuid",
    "is_fallback": false,
    "source": "FASTAPI_LLM"
  },
  "meta": { "is_fallback": false }
}
```

### `POST /ai/predict-churn`

Menerima 11 fitur perilaku pelanggan DS (`frequency`, `total_belanja_rp`, `rata_belanja_rp`, `total_berat_kg`, `rata_berat_kg`, `rasio_express_kilat`, `rasio_satuan`, `freq_layanan_tambahan`, `rata_jeda_hari`, `recency_hari`, `tenure_hari`) dan meneruskannya ke `POST /api/v1/predict-churn` FastAPI. Bila FastAPI offline/timeout, memakai heuristik fallback deterministik berdasarkan `recency_hari` dan `frequency`. Untuk pelanggan yang sudah tercatat, frontend cukup memakai `GET /customers/:phone/churn-risk` atau `GET /customers/churn-risk`, yang menghitung 11 fitur ini otomatis dari riwayat order.

### `POST /chat` (proxy chatbot website, publik)

Menerima `{ "session_id": "…", "messages": [{ "role": "user" | "assistant", "content": "…" }] }` (atau `{ "message": "…", "session_id": "…" }`), meneruskannya ke `POST /api/v1/chat` FastAPI (UDRIL + Adaptive FAISS RAG + Server-Driven UI blocks) dengan timeout khusus `FASTAPI_CHAT_TIMEOUT_MS` (default `9000` ms), mencatat log intent ke `ai_parsing_logs`, serta mengembalikan balasan beserta `blocks`, `quick_replies`, `server_action`, `server_action_result`, dan fallback lokal bila layanan AI offline.

Pada fallback lokal: pertanyaan FAQ operasional (jam buka, lokasi/pick-up, metode pembayaran) dan sapaan dipetakan ke intent `INFO_FAQ`, sedangkan `TANYA_TARIF` memuat tarif aktif dari tabel `services` (`price > 0`, `meta.kb_source: "db_dynamic_fallback"`) dan jatuh ke tarif statis bila basis data gagal dibaca (`"local_static_fallback"`), memisahkan sub-tabel Kiloan, Setrika/Treatment, dan Satuan/Dry Clean.

#### `server_action_result` untuk `LOOKUP_ORDER`

Endpoint ini publik, jadi `LOOKUP_ORDER` dari FastAPI hanya dieksekusi dengan referensi pesanan yang exact di `server_action.order_id` (atau diekstrak dari pesan user terakhir bila FastAPI mengirim `LOOKUP_ORDER` dengan `order_id` kosong), dan hasilnya maksimal satu pesanan. `server_action.customer_name` diabaikan: potongan nama tidak pernah dipakai untuk mencari pesanan, sehingga input generik atau parsial tidak mengembalikan data pelanggan lain.

| `server_action.order_id` | Hasil |
| --- | --- |
| UUID order (dari tautan nota `/nota/:id`) | `matched_by: "ORDER_ID"`, ringkasan nota: `id`, `order_code`, `tracking_code`, `customer_name`, `order_status`, `payment_status`, `total_price`, `created_at`, `receipt_url` |
| Kode lacak 8 karakter `JBLXXXXX` (contoh: `JBL7K9M2`; boleh diawali `#`, huruf kecil, atau `JBL-XXXXX`) | `matched_by: "TRACKING_CODE"`, status saja: `order_code`, `tracking_code`, `order_status`, `payment_status`, `created_at` |
| Kosong, termasuk bila FastAPI hanya mengirim `customer_name` | `found: false`, `reason: "ORDER_REFERENCE_REQUIRED"`, tanpa query database |
| Bentuk lain (kode nota sekuensial `JBL-YYYYMMDD-NNN`, potongan kode, `JB-205`, nama, wildcard `%`) | `found: false`, `reason: "INVALID_ORDER_REFERENCE"`, tanpa query database |

Kode lacak acak 8 karakter mencegah enumerasi, namun pencarian publik lewat kode lacak tetap tidak mengembalikan UUID, `receipt_url`, nama pelanggan, maupun nominal tagihan. `reason` lain: `NOT_FOUND` (format valid, pesanan tidak ada) dan `LOOKUP_UNAVAILABLE` (basis data gagal dibaca). Saat `found: true`, `reason` bernilai `null`.

```json
{
  "type": "LOOKUP_ORDER",
  "found": true,
  "matched_by": "TRACKING_CODE",
  "reason": null,
  "orders": [
    { "order_code": "JBL-20261208-003", "tracking_code": "JBL7K9M2", "order_status": "PROCESSING", "payment_status": "UNPAID", "created_at": "2026-12-08T03:00:00.000Z" }
  ]
}
```

Pencarian dengan nama plus verifikasi sekunder (misal 4 digit terakhir nomor HP) belum didukung karena `server_action` FastAPI belum membawa field verifikasi; menunggu kesepakatan kontrak dengan `ai-service`.

### Antrean Pick-Up Lintas Device (`/pickups`)

- `POST /api/v1/pickups` (publik; opsional token staf): menyimpan permintaan jemput ke tabel `pickup_requests` dengan kode berurutan harian `PKP-YYYYMMDD-001`. Request publik wajib menyertakan `customer_phone` format `08xx` / `+628xx`; staf login yang memindahkan thread chat dengan `source: "WEB_CHAT"` boleh mengosongkan `customer_phone` sampai kasir menimbang cucian.
- `GET /api/v1/pickups` (`STAFF` & `OWNER`): memuat daftar antrean pick-up aktif (opsional filter `?status=MENUNGGU_JEMPUT|MENUNGGU_TIMBANG`).
- `PATCH /api/v1/pickups/:id/status` (`STAFF` & `OWNER`): memperbarui status (`MENUNGGU_JEMPUT` atau `MENUNGGU_TIMBANG`).
- `DELETE /api/v1/pickups/:id` (`STAFF` & `OWNER`): menghapus permintaan pick-up dari antrean setelah kasir menerbitkan nota order.

### Kotak Masuk Chat 2-Arah (`/chat-inbox` & `/chat/sessions`)

- `POST /api/v1/chat` juga menerima `customer_name` opsional. Bila `session_id` dikirim:
  - Ketika `chat_threads.ai_enabled` bernilai `false` (admin sudah mengambil alih), gateway melewati pemanggilan FastAPI, menyimpan pesan pelanggan ke `chat_messages`, menaikkan `unread_by_admin`, dan mengembalikan `ai_paused: true` beserta `thread`.
  - Ketika `ai_enabled` bernilai `true`, gateway menyimpan pesan pelanggan dan balasan asisten ke `chat_threads` & `chat_messages` lalu mengembalikan `thread`.
- `GET /api/v1/chat-inbox` (`STAFF` & `OWNER`): memuat seluruh thread percakapan web beserta riwayat pesan (`messages[]`) urut dari pesan terbaru.
- `POST /api/v1/chat-inbox/:sessionId/reply` (`STAFF` & `OWNER`): mengirim balasan admin `{ "text": "…" }`, otomatis menonaktifkan AI (`ai_enabled: false`), mereset `unread_by_admin`, dan menaikkan `unread_by_customer`.
- `PATCH /api/v1/chat-inbox/:sessionId` (`STAFF` & `OWNER`): memperbarui `{ ai_enabled, status, owner_notified, mark_read }`.
- `GET /api/v1/chat/sessions/:sessionId`, `PATCH /api/v1/chat/sessions/:sessionId/read`, `PATCH /api/v1/chat/sessions/:sessionId/name` (publik): sinkronisasi polling thread 2-arah pada widget pelanggan di `/` (`sessionId` wajib minimal 12 karakter alfanumerik/`._-` anti-enumerasi).

## 5. Catatan

- `created_by` (order), `recorded_by` (transaksi), dan `requested_by` (log `POST /ai/parse-whatsapp`) diisi otomatis dari pengguna yang login. Log `POST /chat` publik tetap `null`.
- `JWT_SECRET` wajib diisi (minimal 32 karakter). Atribut cookie sesi diatur lewat `AUTH_COOKIE_NAME`, `AUTH_COOKIE_SAMESITE`, `AUTH_COOKIE_SECURE`, dan `AUTH_COOKIE_DOMAIN` (lihat `backend/.env.example`).
- Alamat tautan nota memakai `PUBLIC_WEB_URL` (default sama dengan `CLIENT_ORIGIN`); nama usaha di nota memakai `BUSINESS_NAME`.
- Timeout Express → FastAPI default 2000 ms (`FASTAPI_TIMEOUT_MS`), kecuali `POST /ai/draft-message` memakai `FASTAPI_LLM_TIMEOUT_MS` (default 6000 ms, maks 7000 ms) dan `POST /chat` memakai `FASTAPI_CHAT_TIMEOUT_MS` (default 9000 ms).
- Migrasi `20261209101655_order_lifecycle_sla_snapshot` menambah `estimate_source` dan `status_reason`, tiga indeks `orders`, serta menormalkan `customer_phone` lama ke format `08…` sekali jalan.
- Migrasi `20261214140000_add_order_tracking_code` menambah kolom unik `orders.tracking_code` (`VARCHAR(16) NOT NULL`) dan melakukan backfill kode lacak acak 8 karakter (`JBLXXXXX`) sekali jalan untuk seluruh order lama. Jalankan `npx prisma migrate dev` (lokal) atau `npx prisma migrate deploy` setelah pull.
- Migrasi `20261217120000_add_pickup_requests_and_chat_inbox` menambah tabel `pickup_requests`, `chat_threads`, dan `chat_messages` untuk sinkronisasi antrean pick-up dan chat pelanggan 2-arah lintas device.
