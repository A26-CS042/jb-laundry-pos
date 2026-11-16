# Entity Relationship Diagram (ERD) & Kamus Data Teknis
## JB Laundry - POS & Rekap Kas Otomatis MVP (A26-CS042)

Dokumen ini mendefinisikan rancangan basis data relasional PostgreSQL untuk sistem POS dan rekap kas otomatis JB Laundry menggunakan **Prisma ORM**. Skema ini mencakup 5 tabel utama operasional kasir serta tabel log khusus untuk persistensi riwayat layanan **Generative AI (WhatsApp Parser)** dan integrasi metrik prediksi **Data Science**.

---

## 1. Visualisasi Mermaid ERD

```mermaid
erDiagram
    users ||--o{ orders : "membuat (created_by)"
    users ||--o{ transactions : "mencatat (recorded_by)"
    users ||--o{ ai_parsing_logs : "meminta (requested_by)"
    services ||--o{ orders : "dipilih (service_id)"
    orders ||--o{ transactions : "memiliki (order_id)"
    orders ||--o{ ai_parsing_logs : "dihasilkan_dari (order_id)"
    daily_cash_recap ||--o{ transactions : "mengelompokkan (daily_recap_id)"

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
        String code UK "Kode Layanan (CKR, CKE, dll)"
        String name "Nama Paket Layanan"
        ServiceCategory category "KILOAN | SATUAN"
        PackageType package_type "REGULER | EXPRESS | KILAT | SATUAN"
        ServiceUnit unit "KG | PCS"
        Int price "Tarif dalam Rupiah"
        Int default_duration_hours "Durasi pengerjaan default (jam)"
        Boolean is_active "Status Layanan Aktif"
        DateTime created_at "Waktu Dibuat"
        DateTime updated_at "Waktu Diperbarui"
    }

    orders {
        String id PK "UUID"
        String order_code UK "Kode Order Unik (JBL-YYYYMMDD-XXX)"
        String customer_name "Nama Pelanggan"
        String customer_phone "No. WhatsApp Pelanggan"
        String pickup_address "Alamat Jemput / Antar (opsional)"
        OrderSource order_source "WALK_IN | WHATSAPP"
        String service_id FK "Referensi ke services.id"
        Decimal weight_kg "Berat cucian kiloan (> 0 kg)"
        Int quantity "Jumlah item satuan (>= 1 pcs)"
        Json item_details "Rincian JSON multi-item satuan"
        Int total_price "Total tagihan (Rupiah)"
        DateTime estimated_completion_at "Prediksi Waktu Selesai (Model DS)"
        String raw_whatsapp_text "Teks mentah chat WhatsApp"
        String ai_intent_result "Hasil Klasifikasi Intent AI"
        Json ai_extracted_metadata "Entitas & Confidence Score NER AI"
        OrderStatus order_status "RECEIVED | PROCESSING | READY | COMPLETED | CANCELLED"
        PaymentStatus payment_status "UNPAID | PAID"
        String notes "Catatan Khusus Cucian"
        String created_by FK "Referensi ke users.id"
        DateTime created_at "Waktu Order Masuk"
        DateTime updated_at "Waktu Diperbarui"
    }

    transactions {
        String id PK "UUID"
        String order_id FK "Referensi ke orders.id"
        String daily_recap_id FK "Referensi ke daily_cash_recap.id"
        PaymentMethod payment_method "CASH | QRIS | BCA_TRANSFER"
        Int amount "Jumlah uang dibayar"
        DateTime paid_at "Waktu Pembayaran Diterima"
        String recorded_by FK "Referensi ke users.id"
        String notes "Keterangan Pembayaran"
        DateTime created_at "Waktu Transaksi Masuk"
    }

    daily_cash_recap {
        String id PK "UUID"
        DateTime recap_date UK "Tanggal Rekapitulasi (Date)"
        Int total_orders "Akumulasi Jumlah Order Hari Ini"
        Int total_cash "Total Pemasukan Tunai"
        Int total_qris "Total Pemasukan QRIS"
        Int total_bca_transfer "Total Pemasukan Transfer BCA"
        Int total_revenue "Total Keseluruhan Kas Masuk"
        Float predicted_demand_next_day "Prediksi Beban Permintaan Besok (Model DS)"
        DateTime created_at "Waktu Dibuat"
        DateTime updated_at "Waktu Diperbarui"
    }

    ai_parsing_logs {
        String id PK "UUID"
        String raw_chat_text "Teks mentah chat pelanggan dari WA"
        String detected_intent "Intent Terdeteksi (e.g. ORDER_LAUNDRY)"
        Float confidence_score "Tingkat Akurasi/Confidence AI"
        Json extracted_entities "Hasil NER (Nama, Paket, Berat, Alamat)"
        Boolean is_fallback "Flag apakah menggunakan fallback parser"
        String order_id FK "Referensi order jika berhasil dibuat"
        String requested_by FK "Referensi pengguna yang memicu parsing"
        DateTime created_at "Waktu Request AI Diproses"
    }
```

---

## 2. Kamus Data Teknis (Data Dictionary)

### 2.1. Tabel `users`
Tabel penyimpan data akun staf kasir dan pemilik usaha (Pak Mujahidin) untuk autentikasi dan otorisasi sistem POS.

| Kolom | Tipe PostgreSQL | Nullable | Default | Keterangan |
| :--- | :--- | :---: | :---: | :--- |
| `id` | `UUID` / `VARCHAR(36)` | Tidak | `gen_random_uuid()` | Primary Key unik pengguna |
| `name` | `VARCHAR(100)` | Tidak | - | Nama lengkap staf kasir / pemilik |
| `email` | `VARCHAR(150)` | Tidak | - | Alamat email unik untuk login |
| `password_hash` | `VARCHAR(255)` | Tidak | - | Hash sandi menggunakan algoritma Bcrypt |
| `role` | `ENUM ('OWNER', 'STAFF')` | Tidak | `'STAFF'` | Hak akses peran pengguna |
| `is_active` | `BOOLEAN` | Tidak | `true` | Status keaktifan akun pengguna |
| `created_at` | `TIMESTAMPTZ` | Tidak | `CURRENT_TIMESTAMP` | Waktu pembuatan akun |
| `updated_at` | `TIMESTAMPTZ` | Tidak | - | Waktu terakhir data diperbarui |

---

### 2.2. Tabel `services`
Tabel master katalog layanan resmi dan tarif operasional JB Laundry (Kiloan & Satuan).

| Kolom | Tipe PostgreSQL | Nullable | Default | Keterangan |
| :--- | :--- | :---: | :---: | :--- |
| `id` | `UUID` / `VARCHAR(36)` | Tidak | `gen_random_uuid()` | Primary Key unik layanan |
| `code` | `VARCHAR(20)` | Tidak | - | Kode unik layanan (misal: `CKR`, `CKE`, `SPR`) |
| `name` | `VARCHAR(100)` | Tidak | - | Nama paket layanan laundry |
| `category` | `ENUM ('KILOAN', 'SATUAN')` | Tidak | - | Kategori paket cucian |
| `package_type` | `ENUM ('REGULER', 'EXPRESS', 'KILAT', 'SATUAN')` | Tidak | - | Kecepatan/jenis layanan |
| `unit` | `ENUM ('KG', 'PCS')` | Tidak | - | Satuan hitung dasar layanan |
| `price` | `INTEGER` | Tidak | - | Tarif harga resmi per unit dalam Rupiah |
| `default_duration_hours` | `INTEGER` | Tidak | - | Estimasi durasi pengerjaan standar (jam) |
| `is_active` | `BOOLEAN` | Tidak | `true` | Apakah layanan masih aktif ditawarkan |
| `created_at` | `TIMESTAMPTZ` | Tidak | `CURRENT_TIMESTAMP` | Waktu data dibuat |
| `updated_at` | `TIMESTAMPTZ` | Tidak | - | Waktu data diperbarui |

---

### 2.3. Tabel `orders`
Tabel inti transaksi pesanan laundry, menghubungkan kasir, pelanggan, paket layanan, serta menyimpan hasil inferensi model AI (Intent & NER) dan model Data Science (Estimasi Waktu Selesai).

| Kolom | Tipe PostgreSQL | Nullable | Default | Keterangan |
| :--- | :--- | :---: | :---: | :--- |
| `id` | `UUID` / `VARCHAR(36)` | Tidak | `gen_random_uuid()` | Primary Key unik pesanan |
| `order_code` | `VARCHAR(30)` | Tidak | - | Kode unik struk/nota digital (`JBL-YYYYMMDD-XXX`) |
| `customer_name` | `VARCHAR(100)` | Tidak | - | Nama lengkap pelanggan |
| `customer_phone` | `VARCHAR(25)` | Tidak | - | Nomor WhatsApp (format internasional/lokal) |
| `pickup_address` | `TEXT` | Ya | `NULL` | Alamat antar-jemput jika via WhatsApp |
| `order_source` | `ENUM ('WALK_IN', 'WHATSAPP')` | Tidak | `'WALK_IN'` | Kanal asal masuknya pesanan |
| `service_id` | `UUID` / `VARCHAR(36)` | Tidak | - | Foreign Key ke tabel `services(id)` |
| `weight_kg` | `NUMERIC(5, 2)` | Ya | `NULL` | Berat cucian (wajib $> 0$ untuk kiloan) |
| `quantity` | `INTEGER` | Ya | `NULL` | Jumlah item (wajib $\ge 1$ untuk satuan) |
| `item_details` | `JSONB` | Ya | `NULL` | Rincian multi-item jika pemesanan campuran satuan |
| `total_price` | `INTEGER` | Tidak | - | Total biaya transaksi pesanan |
| `estimated_completion_at` | `TIMESTAMPTZ` | Ya | `NULL` | Prediksi waktu cucian selesai (Model DS) |
| `raw_whatsapp_text` | `TEXT` | Ya | `NULL` | Chat mentah jika order bersumber dari WA |
| `ai_intent_result` | `VARCHAR(50)` | Ya | `NULL` | Klasifikasi intent pesan WA dari model AI |
| `ai_extracted_metadata` | `JSONB` | Ya | `NULL` | Payload entitas & confidence score NER |
| `order_status` | `ENUM ('RECEIVED', 'PROCESSING', 'READY', 'COMPLETED', 'CANCELLED')` | Tidak | `'RECEIVED'` | Status tahapan pengerjaan laundry |
| `payment_status` | `ENUM ('UNPAID', 'PAID')` | Tidak | `'UNPAID'` | Status pelunasan pembayaran |
| `notes` | `TEXT` | Ya | `NULL` | Catatan cucian khusus (misal: pakaian luntur) |
| `created_by` | `UUID` / `VARCHAR(36)` | Tidak | - | Foreign Key ke `users(id)` pembuat order |
| `created_at` | `TIMESTAMPTZ` | Tidak | `CURRENT_TIMESTAMP` | Waktu order dibuat |
| `updated_at` | `TIMESTAMPTZ` | Tidak | - | Waktu order diperbarui |

---

### 2.4. Tabel `transactions`
Tabel pencatatan pelunasan dan metode pembayaran tagihan kasir.

| Kolom | Tipe PostgreSQL | Nullable | Default | Keterangan |
| :--- | :--- | :---: | :---: | :--- |
| `id` | `UUID` / `VARCHAR(36)` | Tidak | `gen_random_uuid()` | Primary Key unik transaksi |
| `order_id` | `UUID` / `VARCHAR(36)` | Tidak | - | Foreign Key ke tabel `orders(id)` |
| `daily_recap_id` | `UUID` / `VARCHAR(36)` | Ya | `NULL` | Foreign Key ke tabel `daily_cash_recap(id)` |
| `payment_method` | `ENUM ('CASH', 'QRIS', 'BCA_TRANSFER')` | Tidak | - | Metode pembayaran yang digunakan |
| `amount` | `INTEGER` | Tidak | - | Nominal pembayaran yang diterima |
| `paid_at` | `TIMESTAMPTZ` | Tidak | `CURRENT_TIMESTAMP` | Waktu pembayaran terverifikasi |
| `recorded_by` | `UUID` / `VARCHAR(36)` | Tidak | - | Foreign Key ke `users(id)` pencatat transaksi |
| `notes` | `TEXT` | Ya | `NULL` | Keterangan tambahan transaksi |
| `created_at` | `TIMESTAMPTZ` | Tidak | `CURRENT_TIMESTAMP` | Waktu record transaksi dibuat |

---

### 2.5. Tabel `daily_cash_recap`
Tabel agregasi kas harian otomatis per tanggal untuk mempermudah Pak Mujahidin memantau omset dan rekapitulasi tanpa rekap manual buku fisik.

| Kolom | Tipe PostgreSQL | Nullable | Default | Keterangan |
| :--- | :--- | :---: | :---: | :--- |
| `id` | `UUID` / `VARCHAR(36)` | Tidak | `gen_random_uuid()` | Primary Key unik rekap harian |
| `recap_date` | `DATE` | Tidak | - | Tanggal rekapitulasi (unik per hari) |
| `total_orders` | `INTEGER` | Tidak | `0` | Akumulasi total transaksi order hari tersebut |
| `total_cash` | `INTEGER` | Tidak | `0` | Total omset masuk metode tunai (Cash) |
| `total_qris` | `INTEGER` | Tidak | `0` | Total omset masuk metode QRIS |
| `total_bca_transfer` | `INTEGER` | Tidak | `0` | Total omset masuk metode Transfer BCA |
| `total_revenue` | `INTEGER` | Tidak | `0` | Total penerimaan kas keseluruhan |
| `predicted_demand_next_day` | `DOUBLE PRECISION` | Ya | `NULL` | Prediksi beban pesanan esok hari dari model DS |
| `created_at` | `TIMESTAMPTZ` | Tidak | `CURRENT_TIMESTAMP` | Waktu rekapitulasi dibuat |
| `updated_at` | `TIMESTAMPTZ` | Tidak | - | Waktu data rekapitulasi diperbarui |

---

### 2.6. Tabel `ai_parsing_logs`
Tabel pencatatan riwayat inferensi model Gen AI (NLP Parser WhatsApp) untuk memenuhi kriteria wajib penilaian: *"Riwayat hasil layanan Gen AI tersimpan secara persisten di database"*.

| Kolom | Tipe PostgreSQL | Nullable | Default | Keterangan |
| :--- | :--- | :---: | :---: | :--- |
| `id` | `UUID` / `VARCHAR(36)` | Tidak | `gen_random_uuid()` | Primary Key unik log parsing AI |
| `raw_chat_text` | `TEXT` | Tidak | - | Teks mentah chat WhatsApp yang dikirimkan pengguna |
| `detected_intent` | `VARCHAR(50)` | Tidak | - | Intent hasil klasifikasi model AI |
| `confidence_score` | `DOUBLE PRECISION` | Ya | `NULL` | Skor keyakinan model terhadap klasifikasi |
| `extracted_entities` | `JSONB` | Tidak | - | Data entitas NER (Nama, Paket, Berat, Alamat) |
| `is_fallback` | `BOOLEAN` | Tidak | `false` | True jika inferensi dialihkan ke fallback lokal |
| `order_id` | `UUID` / `VARCHAR(36)` | Ya | `NULL` | ID pesanan jika chat berhasil dikonversi ke order |
| `requested_by` | `UUID` / `VARCHAR(36)` | Ya | `NULL` | Staf pemohon inferensi |
| `created_at` | `TIMESTAMPTZ` | Tidak | `CURRENT_TIMESTAMP` | Waktu inferensi dicatat |

---

## 3. Integritas Relasi & Aturan Cascade
1. **`orders -> services`:** Menjaga referensi paket layanan (`RESTRICT`). Layanan yang pernah digunakan pada pesanan tidak dapat dihapus sembarangan.
2. **`transactions -> orders`:** Menghubungkan pelunasan dengan pesanan terkait. Menghapus pesanan akan menghapus riwayat transaksinya (`CASCADE`).
3. **`transactions -> daily_cash_recap`:** Hubungan agregasi fleksibel (`SET NULL`). Pembukuan tetap aman saat siklus rekap harian disesuaikan.
4. **`ai_parsing_logs -> orders`:** Menautkan log chat ke order yang tercipta (`SET NULL`). Log tetap tersimpan rapi untuk keperluan audit/evaluasi model meskipun order dibatalkan.
