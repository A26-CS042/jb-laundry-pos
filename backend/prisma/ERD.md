# Entity Relationship Diagram (ERD) & Kamus Data Teknis
## JB Laundry - POS & Rekap Kas Otomatis MVP (A26-CS042)

Dokumen ini mendefinisikan rancangan basis data relasional PostgreSQL untuk sistem POS dan rekap kas otomatis JB Laundry menggunakan **Prisma ORM**. Model layanan mengikuti **standar 3-dimensi Data Science** di Project Hub (26 Nov 2026): `clothing_type` × `laundry_type` × `additional_service`, menggantikan enum lama `service_code` (`CKR`, `CKE`, `CKK`, dst.).

---

## 1. Visualisasi Mermaid ERD

```mermaid
erDiagram
    users |o--o{ orders : "membuat (created_by)"
    users |o--o{ transactions : "mencatat (recorded_by)"
    users |o--o{ ai_parsing_logs : "meminta (requested_by)"
    orders ||--o{ transactions : "memiliki (order_id)"
    orders |o--o{ ai_parsing_logs : "dihasilkan_dari (order_id)"
    chat_threads ||--o{ chat_messages : "memuat (thread_id)"

    pickup_requests {
        String id PK "UUID"
        String order_code UK "Kode antrean sementara (PKP-YYYYMMDD-XXX)"
        String customer_name "Nama pelanggan"
        String customer_phone "Nomor WhatsApp pelanggan"
        PickupLocationType location_type "POS_WISMA_SANI | OUTLET | RUMAH"
        String pickup_location "Alamat atau titik jemput"
        PickupBagType bag_type "TOTEBAG_JB | KANTONG_PLASTIK | TAS_KAIN_SENDIRI | LAINNYA"
        String bag_label "Label wadah cucian"
        Json checklist "Daftar item dan jumlah potong"
        Int total_pieces "Total potong cucian"
        Json detected_satuan "Item satuan terdeteksi"
        String note "Catatan pelanggan"
        Json ai_tags "Tag catatan otomatis"
        PickupRequestStatus status "MENUNGGU_JEMPUT | MENUNGGU_TIMBANG"
        PickupRequestSource source "PUBLIC_FORM | WEB_CHAT"
        DateTime created_at "Waktu masuk"
        DateTime updated_at "Waktu diperbarui"
    }

    chat_threads {
        String id PK "UUID"
        String session_id UK "ID sesi percakapan web"
        String customer_name "Nama pelanggan"
        String customer_phone "Nomor WA opsional"
        String last_message_text "Cuplikan pesan terakhir"
        String intent "Intent terakhir"
        Float confidence "Skor kepercayaan AI"
        Boolean is_fallback "Status fallback AI"
        String status "Status penanganan thread"
        String route_label "Rute eskalasi / kotak masuk"
        String suggested_reply "Draf balasan asisten"
        Boolean ai_enabled "Status asisten AI aktif/nonaktif"
        Int unread_by_admin "Pesan belum dibaca admin"
        Int unread_by_customer "Balasan admin belum dibaca pelanggan"
        Boolean owner_notified "Penanda laporan ke owner"
        DateTime last_message_at "Waktu pesan terakhir"
        DateTime created_at "Waktu dibuat"
        DateTime updated_at "Waktu diperbarui"
    }

    chat_messages {
        String id PK "UUID"
        String thread_id FK "Referensi ke chat_threads.id"
        ChatSenderType sender "customer | bot | admin"
        String sender_name "Nama pengirim"
        UserRole sender_role "OWNER | STAFF (opsional)"
        String text "Isi pesan"
        String state "sent | text | guardrail | error"
        Json rich_block "Payload blok UI terstruktur"
        String source_meta "Metadata intent respons"
        DateTime created_at "Waktu pesan dikirim"
    }

    users {
        String id PK "UUID"
        String name "Nama Staf / Pemilik"
        String email UK "Alamat Email Unik"
        String password_hash "Hash Bcrypt"
        UserRole role "OWNER | STAFF"
        Boolean is_active "Status Akun Aktif"
        DateTime created_at "Waktu Dibuat"
        DateTime updated_at "Waktu Diperbarui"
    }

    services {
        String id PK "UUID"
        TariffDimension dimension "LAUNDRY_TYPE | ADDITIONAL_SERVICE"
        String code "Nilai enum dimensi (REGULER, SETRIKA, dll)"
        String name "Nama layanan"
        PricingUnit pricing_unit "PER_KG | PER_ORDER"
        Int price "Tarif dalam Rupiah"
        Int default_duration_hours "SLA standar (jam), opsional"
        Boolean is_active "Status tarif aktif"
        DateTime created_at "Waktu Dibuat"
        DateTime updated_at "Waktu Diperbarui"
    }

    settings {
        String key PK "Kunci pengaturan"
        String value "Nilai pengaturan"
        String description "Keterangan"
        DateTime updated_at "Waktu Diperbarui"
    }

    orders {
        String id PK "UUID"
        String order_code UK "Kode Order Unik (JBL-YYYYMMDD-XXX)"
        String tracking_code UK "Kode Lacak 8 Karakter Publik (JBLXXXXX)"
        String customer_name "Nama Pelanggan"
        String customer_phone "No. WhatsApp Pelanggan"
        String pickup_address "Alamat Jemput / Antar (opsional)"
        OrderSource order_source "WALK_IN | WHATSAPP"
        ClothingType clothing_type "BIASA | SATUAN | BIASA_SATUAN"
        LaundryType laundry_type "REGULER | EXPRESS | KILAT | KHUSUS"
        AdditionalService additional_service "TIDAK_ADA | SETRIKA | ... | LAINNYA"
        Decimal weight_kg "Berat kiloan (0 untuk SATUAN)"
        Int price_per_kg "Snapshot tarif per kg"
        Int kiloan_subtotal "Biaya kiloan setelah pembulatan"
        Int additional_fee "Biaya flat layanan tambahan"
        Int satuan_price "Nominal manual satuan"
        Int total_price "Total tagihan (Rupiah)"
        DateTime estimated_completion_at "Prediksi Waktu Selesai (Model DS)"
        String raw_whatsapp_text "Teks mentah chat WhatsApp"
        String ai_intent_result "Hasil Klasifikasi Intent AI"
        Json ai_extracted_metadata "Entitas & Confidence Score NER AI"
        OrderStatus order_status "RECEIVED | PROCESSING | READY | COMPLETED | CANCELLED"
        PaymentStatus payment_status "UNPAID | PAID"
        String notes "Catatan Khusus Cucian"
        String created_by FK "Referensi ke users.id (opsional)"
        DateTime created_at "Waktu Order Masuk"
        DateTime updated_at "Waktu Diperbarui"
    }

    transactions {
        String id PK "UUID"
        String order_id FK "Referensi ke orders.id"
        PaymentMethod payment_method "CASH | QRIS | BCA_TRANSFER"
        Int amount "Jumlah uang dibayar"
        DateTime paid_at "Waktu Pembayaran Diterima"
        String idempotency_key UK "Kunci idempotensi pembayaran opsional"
        String recorded_by FK "Referensi ke users.id (opsional)"
        String notes "Keterangan Pembayaran"
        DateTime created_at "Waktu Transaksi Masuk"
    }

    ai_parsing_logs {
        String id PK "UUID"
        String raw_chat_text "Teks mentah chat pelanggan dari WA"
        String detected_intent "Intent Terdeteksi (PEMESANAN, dll)"
        Float confidence_score "Tingkat Akurasi/Confidence AI"
        Json extracted_entities "Hasil NER (Nama, Layanan, Berat, Alamat)"
        Boolean is_fallback "Flag apakah menggunakan fallback parser"
        String order_id FK "Referensi order jika berhasil dibuat"
        String requested_by FK "Referensi pengguna yang memicu parsing"
        DateTime created_at "Waktu Request AI Diproses"
    }
```

---

## 2. Kamus Data Teknis (Data Dictionary)

### 2.1. Tabel `users`
Akun staf kasir dan pemilik usaha untuk autentikasi dan otorisasi sistem POS.

| Kolom | Tipe PostgreSQL | Nullable | Default | Keterangan |
| :--- | :--- | :---: | :---: | :--- |
| `id` | `TEXT` (UUID) | Tidak | `uuid()` | Primary Key unik pengguna |
| `name` | `VARCHAR(100)` | Tidak | - | Nama lengkap staf kasir / pemilik |
| `email` | `VARCHAR(150)` | Tidak | - | Alamat email unik untuk login |
| `password_hash` | `VARCHAR(255)` | Tidak | - | Hash sandi menggunakan algoritma Bcrypt |
| `role` | `ENUM ('OWNER', 'STAFF')` | Tidak | `'STAFF'` | Hak akses peran pengguna |
| `is_active` | `BOOLEAN` | Tidak | `true` | Status keaktifan akun pengguna |
| `created_at` | `TIMESTAMP(3)` | Tidak | `CURRENT_TIMESTAMP` | Waktu pembuatan akun |
| `updated_at` | `TIMESTAMP(3)` | Tidak | - | Waktu terakhir data diperbarui |

---

### 2.2. Tabel `services`
Katalog tarif per dimensi layanan. Satu baris per nilai enum `laundry_type` atau `additional_service`, sehingga pemilik dapat mengubah tarif tanpa mengubah kode.

| Kolom | Tipe PostgreSQL | Nullable | Default | Keterangan |
| :--- | :--- | :---: | :---: | :--- |
| `id` | `TEXT` (UUID) | Tidak | `uuid()` | Primary Key |
| `dimension` | `ENUM ('LAUNDRY_TYPE', 'ADDITIONAL_SERVICE')` | Tidak | - | Dimensi tarif |
| `code` | `VARCHAR(30)` | Tidak | - | Nilai enum dimensi; unik bersama `dimension` |
| `name` | `VARCHAR(100)` | Tidak | - | Nama layanan untuk ditampilkan |
| `pricing_unit` | `ENUM ('PER_KG', 'PER_ORDER')` | Tidak | - | `PER_KG` dikali berat; `PER_ORDER` biaya flat per nota |
| `price` | `INTEGER` | Tidak | - | Tarif dalam Rupiah |
| `default_duration_hours` | `INTEGER` | Ya | `NULL` | SLA standar (Reguler 72, Express 24, Kilat 12) |
| `is_active` | `BOOLEAN` | Tidak | `true` | Tarif nonaktif ditolak saat membuat order |
| `created_at` / `updated_at` | `TIMESTAMP(3)` | Tidak | - | Audit waktu |

Tarif awal (seed):

| `dimension` | `code` | `pricing_unit` | `price` |
| :--- | :--- | :--- | ---: |
| `LAUNDRY_TYPE` | `REGULER` | `PER_KG` | 7.000 |
| `LAUNDRY_TYPE` | `EXPRESS` | `PER_KG` | 10.000 |
| `LAUNDRY_TYPE` | `KILAT` | `PER_KG` | 12.000 |
| `LAUNDRY_TYPE` | `KHUSUS` | `PER_KG` | 0 (tarif dari varian setrika) |
| `ADDITIONAL_SERVICE` | `TIDAK_ADA` | `PER_ORDER` | 0 |
| `ADDITIONAL_SERVICE` | `SETRIKA` | `PER_KG` | 6.000 |
| `ADDITIONAL_SERVICE` | `SETRIKA_EXPRESS` | `PER_KG` | 8.000 |
| `ADDITIONAL_SERVICE` | `SETRIKA_KILAT` | `PER_KG` | 10.000 |
| `ADDITIONAL_SERVICE` | `TREATMENT` | `PER_ORDER` | 10.000 |
| `ADDITIONAL_SERVICE` | `LAINNYA` | `PER_ORDER` | 0 |

---

### 2.3. Tabel `settings`
Pengaturan bisnis key-value.

| Kolom | Tipe PostgreSQL | Nullable | Keterangan |
| :--- | :--- | :---: | :--- |
| `key` | `VARCHAR(50)` | Tidak | Primary Key |
| `value` | `VARCHAR(100)` | Tidak | Nilai pengaturan |
| `description` | `TEXT` | Ya | Keterangan |
| `updated_at` | `TIMESTAMP(3)` | Tidak | Waktu diperbarui |

| `key` | Nilai awal | Keterangan |
| :--- | :--- | :--- |
| `price_rounding_mode` | `NEAREST` | `NEAREST` (ke kelipatan terdekat) atau `FLOOR` (ke bawah) |
| `price_rounding_unit` | `1000` | Kelipatan pembulatan biaya kiloan (Rupiah) |

---

### 2.4. Tabel `orders`
Tabel inti pesanan laundry, menyimpan 3 dimensi layanan, snapshot rincian harga, serta hasil inferensi AI (Intent & NER) dan DS (estimasi waktu selesai).

| Kolom | Tipe PostgreSQL | Nullable | Default | Keterangan |
| :--- | :--- | :---: | :---: | :--- |
| `id` | `TEXT` (UUID) | Tidak | `uuid()` | Primary Key |
| `order_code` | `VARCHAR(30)` | Tidak | - | Kode nota unik `JBL-YYYYMMDD-XXX` (tanggal WIB) |
| `tracking_code` | `VARCHAR(16)` | Tidak | - | Kode lacak unik 8 karakter `JBLXXXXX` (huruf/angka bebas ambigu) untuk pelacakan publik |
| `customer_name` | `VARCHAR(100)` | Tidak | - | Nama pelanggan |
| `customer_phone` | `VARCHAR(25)` | Tidak | - | Nomor WhatsApp untuk nota digital |
| `pickup_address` | `TEXT` | Ya | `NULL` | Alamat antar-jemput |
| `order_source` | `ENUM ('WALK_IN', 'WHATSAPP')` | Tidak | `'WALK_IN'` | Kanal asal pesanan |
| `clothing_type` | `ENUM ('BIASA', 'SATUAN', 'BIASA_SATUAN')` | Tidak | - | Dimensi 1 |
| `laundry_type` | `ENUM ('REGULER', 'EXPRESS', 'KILAT', 'KHUSUS')` | Tidak | - | Dimensi 2 |
| `additional_service` | `ENUM (...)` | Tidak | `'TIDAK_ADA'` | Dimensi 3 |
| `weight_kg` | `NUMERIC(5, 2)` | Tidak | `0` | Berat kiloan; `0` untuk `SATUAN` |
| `price_per_kg` | `INTEGER` | Tidak | `0` | Snapshot tarif per kg yang dipakai |
| `kiloan_subtotal` | `INTEGER` | Tidak | `0` | Biaya kiloan setelah pembulatan |
| `additional_fee` | `INTEGER` | Tidak | `0` | Biaya flat layanan tambahan (`PER_ORDER`) |
| `satuan_price` | `INTEGER` | Tidak | `0` | Nominal manual untuk `SATUAN` / `BIASA_SATUAN` |
| `total_price` | `INTEGER` | Tidak | - | `kiloan_subtotal + additional_fee + satuan_price` |
| `estimated_completion_at` | `TIMESTAMP(3)` | Ya | `NULL` | Prediksi waktu selesai (Model DS) |
| `raw_whatsapp_text` | `TEXT` | Ya | `NULL` | Chat mentah jika order dari WA |
| `ai_intent_result` | `VARCHAR(50)` | Ya | `NULL` | Intent pesan WA dari model AI |
| `ai_extracted_metadata` | `JSONB` | Ya | `NULL` | Entitas & confidence NER |
| `order_status` | `ENUM (...)` | Tidak | `'RECEIVED'` | Tahapan pengerjaan |
| `payment_status` | `ENUM ('UNPAID', 'PAID')` | Tidak | `'UNPAID'` | Status pelunasan |
| `notes` | `TEXT` | Ya | `NULL` | Catatan cucian khusus |
| `created_by` | `TEXT` | Ya | `NULL` | FK `users(id)`; terisi setelah modul autentikasi tersedia |
| `created_at` / `updated_at` | `TIMESTAMP(3)` | Tidak | - | Audit waktu (`created_at` ter-index) |

---

### 2.5. Tabel `transactions`
Pencatatan pembayaran kasir (boleh dicicil).

| Kolom | Tipe PostgreSQL | Nullable | Default | Keterangan |
| :--- | :--- | :---: | :---: | :--- |
| `id` | `TEXT` (UUID) | Tidak | `uuid()` | Primary Key |
| `order_id` | `TEXT` | Tidak | - | FK `orders(id)` (ter-index) |
| `payment_method` | `ENUM ('CASH', 'QRIS', 'BCA_TRANSFER')` | Tidak | - | Metode pembayaran |
| `amount` | `INTEGER` | Tidak | - | Nominal yang diterima, maks sisa tagihan |
| `paid_at` | `TIMESTAMP(3)` | Tidak | `CURRENT_TIMESTAMP` | Waktu pembayaran (ter-index untuk rekap) |
| `idempotency_key` | `VARCHAR(100)` | Ya | `NULL` | Kunci idempotensi opsional (`UNIQUE`) untuk mencegah pembayaran ganda saat retry |
| `recorded_by` | `TEXT` | Ya | `NULL` | FK `users(id)`; terisi setelah modul autentikasi tersedia |
| `notes` | `TEXT` | Ya | `NULL` | Keterangan tambahan |
| `created_at` | `TIMESTAMP(3)` | Tidak | `CURRENT_TIMESTAMP` | Waktu record dibuat |

---

### 2.6. Tabel `ai_parsing_logs`
Riwayat inferensi model Gen AI (Parser WhatsApp), memenuhi kriteria *"Riwayat hasil layanan Gen AI tersimpan secara persisten di database"*. Ter-index pada `order_id` dan `created_at`.

| Kolom | Tipe PostgreSQL | Nullable | Default | Keterangan |
| :--- | :--- | :---: | :---: | :--- |
| `id` | `TEXT` (UUID) | Tidak | `uuid()` | Primary Key |
| `raw_chat_text` | `TEXT` | Tidak | - | Teks mentah chat WhatsApp |
| `detected_intent` | `VARCHAR(50)` | Tidak | - | Intent hasil klasifikasi |
| `confidence_score` | `DOUBLE PRECISION` | Ya | `NULL` | Skor keyakinan model |
| `extracted_entities` | `JSONB` | Tidak | - | Entitas NER |
| `is_fallback` | `BOOLEAN` | Tidak | `false` | True jika memakai fallback lokal |
| `order_id` | `TEXT` | Ya | `NULL` | Pesanan yang tercipta dari chat (ter-index) |
| `requested_by` | `TEXT` | Ya | `NULL` | Staf pemohon inferensi |
| `created_at` | `TIMESTAMP(3)` | Tidak | `CURRENT_TIMESTAMP` | Waktu inferensi dicatat (ter-index) |

---

## 3. Integritas Relasi & Aturan Cascade
1. **`orders` tidak lagi ber-FK ke `services`:** order menyimpan nilai enum 3 dimensi dan snapshot harga, sehingga tarif di `services` bebas diubah tanpa mengubah nota lama.
2. **`orders/transactions -> users`:** `SET NULL`. Menghapus akun staf tidak menghapus riwayat pesanan atau kas.
3. **`transactions -> orders`:** `CASCADE`. Menghapus pesanan ikut menghapus riwayat pembayarannya.
4. **`ai_parsing_logs -> orders`:** `SET NULL`. Log tetap tersimpan untuk audit/evaluasi model meskipun order dihapus.
5. **`chat_messages -> chat_threads`:** `CASCADE`. Menghapus thread percakapan ikut menghapus seluruh riwayat pesan di dalamnya.
