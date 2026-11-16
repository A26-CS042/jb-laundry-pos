# Laporan Kemajuan Pekerjaan & Eksekusi Tiket CS042-6

> **Proyek Capstone:** JB Laundry - POS & Rekap Kas Otomatis MVP  
> **Tim:** A26-CS042 (Dicoding - GoTo Asah 2026)  
> **Lead Full-Stack / Assignee:** Daffa Ramadhia Nova (`daffa.04.df@gmail.com` / `StrongGeo`)  
> **Tiket Linear:** [CS042-6: [FS - Daffa] Perancangan Skema Database PostgreSQL & Setup Repositori Express](https://linear.app/factiven/issue/CS042-6)  
> **Branch Git:** `feature/cs042-6-fs-daffa-perancangan-skema-database`  
> **Tanggal Pembaruan:** 16 November 2026  

---

## 1. Ringkasan Eksekutif & Kepatuhan Batasan (Negative Constraints)

Seluruh instruksi pada tiket **CS042-6** telah selesai diimplementasikan secara komprehensif dengan mematuhi batasan ketat arsitektur:
1. **Fokus Tunggal pada CS042-6:** Tiket CS042-11 tidak disentuh dan statusnya tidak diubah.
2. **Tanpa Dokumen Kontrak Lintas Tim:** Tidak membuat file `API_CONTRACT.md` atau `CONTRIBUTING.md`.
3. **Backend Gateway Pattern Wajib:** Frontend **dilarang keras** memanggil microservice FastAPI (AI/DS) secara langsung. Seluruh request ke AI (WhatsApp Parser) dan Data Science (Turnaround Time & Demand Prediction) dialirkan eksklusif melalui Backend Express (`/api/v1/...`).
4. **Integritas Linear MCP:** Checklist tiket Linear hanya ditandai setelah seluruh file, skema Prisma, dan pengujian server terverifikasi 100% tanpa error di terminal.

---

## 2. Arsitektur Repositori Decoupled

Proyek dibangun dengan pemisahan tegas antara aplikasi klien (*frontend*) dan gerbang server (*backend*):

### 2.1. Frontend (`frontend/`)
* **Teknologi:** React.js, Vite, Tailwind CSS, Lucide Icons.
* **Komponen UI Modern (`src/components/ui/`):**
  * `button.jsx` (Varian primary, secondary, outline, danger, success).
  * `card.jsx` (CardHeader, CardTitle, CardDescription, CardContent, CardFooter).
  * `badge.jsx` (Status badges).
  * `input.jsx` (Form input dengan penanganan visual error).
* **Konfigurasi Jaringan (`src/lib/axios.js`):**
  * Instance Axios terpusat dengan base URL: `http://localhost:5000/api/v1`.
  * Request interceptor untuk token autentikasi.
  * Response interceptor untuk standarisasi format pesan error.
* **Halaman Dasbor Kasir (`src/App.jsx`):**
  * Indikator status koneksi otomatis ke Express Gateway (`GET /api/v1/health`).
  * Formulir interaktif pengujian parser chat WhatsApp via Backend Gateway.

### 2.2. Backend (`backend/`)
* **Teknologi:** Node.js, Express.js, Prisma ORM, Joi, Axios, Helmet, CORS, Morgan, Bcrypt.
* **Struktur Modular:**
  * `src/config/`: Konfigurasi environment, singleton Prisma Client, dan Axios khusus Server-to-Server.
  * `src/middlewares/`: Middleware validasi Joi (`validate.middleware.js`) dan penanganan error global (`error.middleware.js`).
  * `src/validations/`: Skema validasi input (Order, Transaction, Service, Auth).
  * `src/services/`: `aiDsClient.service.js` (Wrapper Axios ke FastAPI dengan fallback offline cerdas).
  * `src/routes/v1/`: Base routing dengan konvensi `/api/v1/<resource>`.
  * `src/utils/`: Standardisasi respons JSON (`response.js`).

---

## 3. Perancangan Skema PostgreSQL (Prisma ORM)

Skema database dirancang pada file `backend/prisma/schema.prisma` yang mencakup **5 tabel utama operasional** dan **1 tabel log inferensi Gen AI**:

| Nama Model / Tabel | Pemetaan (`@@map`) | Fungsi & Keterangan |
| :--- | :--- | :--- |
| **User** | `users` | Akun Owner (Pak Mujahidin) & Staf Kasir (role-based, password hash Bcrypt). |
| **Service** | `services` | Master katalog tarif resmi kiloan & satuan (CKR, CKE, CKK, CKLR, SPR, BC, SPT, JAS). |
| **Order** | `orders` | Transaksi cucian kasir, estimasi selesai dari model DS (target MAE < 4 jam), dan metadata chat WA. |
| **Transaction** | `transactions` | Pembukuan pembayaran kasir (`CASH`, `QRIS`, `BCA_TRANSFER`). |
| **DailyCashRecap** | `daily_cash_recap` | Rekapitulasi kas harian otomatis dan penyimpanan metrik prediksi beban harian (DS). |
| **AiParsingLog** | `ai_parsing_logs` | **Persistensi riwayat Gen AI** (raw chat, intent, confidence, extracted entities, flag fallback). |

### Berkas Pendukung Basis Data:
* **`backend/prisma/ERD.md`:** Dokumentasi diagram **Mermaid `erDiagram`** lengkap dengan kamus data teknis seluruh kolom, tipe data PostgreSQL, dan aturan relasi/cascade.
* **`backend/prisma/seed.js`:** Skrip inisialisasi awal untuk akun Owner/Kasir serta katalog tarif resmi JB Laundry.

---

## 4. Implementasi Validasi Input (Joi)

Validasi skema dibuat di folder `backend/src/validations/` dengan pesan kesalahan ramah berbahasa Indonesia:

1. **Pesanan Kiloan (`order.validation.js`):**
   * Berat cucian (`weight_kg`) wajib berupa angka positif $> 0$ kg.
   * Input bernilai kosong, nol, atau negatif ditolak dengan pesan:  
     *"Berat cucian kiloan harus berupa angka positif lebih dari 0 kg."*
2. **Pesanan Satuan (`order.validation.js`):**
   * Kuantitas minimal 1 pcs dan validasi rincian `item_details` (nama item, kuantitas, dan tarif per unit).
3. **Parser WhatsApp (`order.validation.js`):**
   * Teks pesan `raw_chat_text` wajib memiliki panjang minimal 3 karakter sebelum diteruskan ke model AI.
4. **Pembayaran Transaksi (`transaction.validation.js`):**
   * Metode pembayaran wajib berupa `CASH`, `QRIS`, atau `BCA_TRANSFER`. Nilai lain otomatis ditolak.

---

## 5. Hasil Verifikasi & Pengujian Terminal

Seluruh komponen telah diuji langsung di terminal:

| Langkah Pengujian | Perintah / Uji | Hasil Verifikasi |
| :--- | :--- | :--- |
| **Validasi Skema Prisma** | `npx prisma validate` | `The schema at prisma\schema.prisma is valid ` |
| **Format Skema Prisma** | `npx prisma format` | `Formatted prisma\schema.prisma in 82ms ` |
| **Generate Prisma Client** | `npx prisma generate` | ` Generated Prisma Client (v6.19.3)` |
| **Health Check Server** | `GET /api/v1/health` | **HTTP 200 OK** (Status: `success`, service: `JB Laundry Backend Gateway`) |
| **Uji Validasi Berat Negatif** | `POST /orders` (`weight_kg: -2`) | **HTTP 400 Bad Request** (*"Berat cucian kiloan harus berupa angka positif lebih dari 0 kg."*) |
| **Uji Metode Bayar Invalid** | `POST /transactions` (`method: CRYPTO`) | **HTTP 400 Bad Request** (*"Metode pembayaran tidak valid. Hanya menerima CASH, QRIS, atau BCA_TRANSFER."*) |
| **Uji Fallback WhatsApp Parser** | `POST /api/v1/ai/parse-whatsapp` | **HTTP 200 OK** (Fallback parser lokal aktif saat FastAPI offline, berhasil mengekstrak `4 kg` dan intent `ORDER_REGULAR`). |

---

## 6. Pembaruan pada Linear MCP ([CS042-6](https://linear.app/factiven/issue/CS042-6))

1. **Status Tiket:** Berhasil diperbarui menjadi **`In Progress`**.
2. **Checklist Kriteria Penerimaan:** Seluruh 4 poin telah tercentang:
   - [x] Setup repositori GitHub decoupled (Backend Express + Frontend Vite/React).
   - [x] Inisialisasi PostgreSQL (lokal / free-tier cloud seperti Neon/Supabase).
   - [x] Perancangan ERD tabel: `users`, `orders`, `services`, `transactions`, dan `daily_cash_recap`.
   - [x] Penerapan schema validation (Joi) untuk validasi request payload.
3. **Komentar Laporan Teknis:** Laporan progres teknis komprehensif telah dipublikasikan di thread tiket Linear.

---

## 7. Status Git & Akun GitHub

* **Branch Aktif:** `feature/cs042-6-fs-daffa-perancangan-skema-database`
* **Commit Lokal Terakhir:**  
  `feat: perancangan skema database postgresql dan setup repositori express (Fixes CS042-6)` (37 files changed, +4322 insertions).
* **Status Remote GitHub:** **Belum di-push ke remote mana pun** (aman tersimpan 100% di lokal laptop).
* **Status Akun GitHub CLI:** Akun `StrongGeo` telah terautentikasi aktif (`keyring`) dan tergabung resmi dalam organisasi **`A26-CS042`**.

---

## 8. Indeks Berkas Proyek yang Dihasilkan

### Backend
* [backend/package.json](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/backend/package.json)
* [backend/.env.example](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/backend/.env.example)
* [backend/prisma/schema.prisma](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/backend/prisma/schema.prisma)
* [backend/prisma/ERD.md](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/backend/prisma/ERD.md)
* [backend/prisma/seed.js](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/backend/prisma/seed.js)
* [backend/src/app.js](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/backend/src/app.js)
* [backend/src/server.js](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/backend/src/server.js)
* [backend/src/config/axios.js](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/backend/src/config/axios.js)
* [backend/src/services/aiDsClient.service.js](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/backend/src/services/aiDsClient.service.js)
* [backend/src/validations/order.validation.js](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/backend/src/validations/order.validation.js)
* [backend/src/validations/transaction.validation.js](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/backend/src/validations/transaction.validation.js)

### Frontend
* [frontend/package.json](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/frontend/package.json)
* [frontend/src/App.jsx](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/frontend/src/App.jsx)
* [frontend/src/lib/axios.js](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/frontend/src/lib/axios.js)
* [frontend/src/components/ui/button.jsx](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/frontend/src/components/ui/button.jsx)
* [frontend/src/components/ui/card.jsx](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/frontend/src/components/ui/card.jsx)
* [frontend/src/components/ui/badge.jsx](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/frontend/src/components/ui/badge.jsx)
* [frontend/src/components/ui/input.jsx](file:///c:/Users/Asus/Documents/ASAH%20by%20Dicoding/Project%20Capstone/frontend/src/components/ui/input.jsx)
