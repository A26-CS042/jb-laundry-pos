# Daftar Issue Linear - Daffa Ramadhia Nova

> **Workspace:** [Factiven](https://linear.app/factiven)  
> **Team:** A26-CS042  
> **Project:** JB Laundry - POS & Rekap Kas Otomatis MVP  
> **Assignee:** Daffa Ramadhia Nova (`daffa.04.df@gmail.com`)  
> **Tanggal Pembaruan:** 16 November 2026  

---

## Ringkasan Issue

| ID | Judul | Milestone | Deadline | Prioritas | Status |
| :--- | :--- | :--- | :--- | :---: | :---: |
| [CS042-6](https://linear.app/factiven/issue/CS042-6) | `[FS - Daffa]` Perancangan Skema Database PostgreSQL & Setup Repositori Express | M1 | 26 Nov 2026 | High | Todo |
| [CS042-11](https://linear.app/factiven/issue/CS042-11) | `[All]` Kesepakatan Kontrak Integrasi API Antar-Tim & Konvensi Git Workflow | M1 | 26 Nov 2026 | Urgent | Todo |
| [CS042-13](https://linear.app/factiven/issue/CS042-13) | `[FS - Daffa]` Pembuatan REST API Transaksi Kasir, Kalkulasi Tarif & Integrasi DB | M2 | 04 Des 2026 | High | Todo |
| [CS042-17](https://linear.app/factiven/issue/CS042-17) | `[All]` Penyusunan Laporan Kemajuan Capstone (Progress Report Minggu 2) | M2 | 04 Des 2026 | High | Todo |
| [CS042-21](https://linear.app/factiven/issue/CS042-21) | `[FS - Daffa & Oldy]` Fitur Ekspor / Unduh Laporan Rekapitulasi Kas ke PDF (jsPDF) | M3 | 12 Des 2026 | High | Todo |
| [CS042-22](https://linear.app/factiven/issue/CS042-22) | `[All]` Cloud Deployment ke Layanan Free-Tier (Vercel, Render, & PostgreSQL Cloud) | M3 | 12 Des 2026 | Urgent | Todo |
| [CS042-24](https://linear.app/factiven/issue/CS042-24) | `[All]` Uji Coba Pengguna (UAT) & Pengisian Lembar Feedback bersama Pak Mujahidin | M4 | 20 Des 2026 | Urgent | Todo |
| [CS042-27](https://linear.app/factiven/issue/CS042-27) | `[All]` Finalisasi Repositori GitHub & Persiapan Presentasi Final Capstone | M4 | 20 Des 2026 | High | Todo |

---

## Rincian Issue per Milestone

### Milestone 1: Perancangan UI/DB, Setup Repo, & Data Preparation

#### 1. [CS042-6: [FS - Daffa] Perancangan Skema Database PostgreSQL & Setup Repositori Express](https://linear.app/factiven/issue/CS042-6/fs-daffa-perancangan-skema-database-postgresql-and-setup-repositori)
- **Status:** Todo
- **Prioritas:** High
- **Tenggat Waktu:** 26 November 2026
- **Git Branch:** `feature/cs042-6-fs-daffa-perancangan-skema-database`
- **Labels:** `type:api`, `quest:main`, `track:fullstack`
- **Penanggung Jawab:**
  - **PIC:** Daffa Ramadhia Nova (FS)
  - **Reviewer:** Oldy Hamonangan (FS)
- **Deskripsi Pekerjaan:**  
  Menyiapkan arsitektur backend terpisah (*decoupled*) menggunakan Express.js, inisialisasi basis data relasional PostgreSQL, serta penyusunan skema data terstruktur.
- **Checklist & Acceptance Criteria:**
  - [ ] Setup repositori GitHub decoupled (Backend Express + Frontend Vite/React).
  - [ ] Inisialisasi PostgreSQL (lokal / free-tier cloud seperti Neon/Supabase).
  - [ ] Perancangan ERD tabel: `users` (otentikasi staf/pemilik), `orders` (detail pesanan), `services` (katalog tarif kiloan & satuan), `transactions` (pembayaran Cash, QRIS, Transfer BCA), dan `daily_cash_recap`.
  - [ ] Penerapan schema validation (Joi) untuk validasi request payload.

---

#### 2. [CS042-11: [All] Kesepakatan Kontrak Integrasi API Antar-Tim & Konvensi Git Workflow](https://linear.app/factiven/issue/CS042-11/all-kesepakatan-kontrak-integrasi-api-antar-tim-and-konvensi-git)
- **Status:** Todo
- **Prioritas:** Urgent
- **Tenggat Waktu:** 26 November 2026
- **Git Branch:** `feature/cs042-11-all-kesepakatan-kontrak-integrasi-api-antar`
- **Labels:** `type:docs`, `quest:main`
- **Penanggung Jawab:**
  - **Seluruh Anggota Tim (FS, AE, DS)**
  - **Fasilitator:** Daffa Ramadhia Nova (Lead) & Devano Abinaya Fathan
- **Deskripsi Pekerjaan:**  
  Rapat sinkronisasi awal untuk menyepakati format data, kontrak endpoint API antar-service, dan aturan branching Git sebelum pengerjaan paralel dimulai.
- **Checklist & Acceptance Criteria:**
  - [ ] Kesepakatan URL API & format payload JSON antara Express (Node.js) dan FastAPI (Python).
  - [ ] Aturan branching GitHub (`main`, `development`, `feat/...`, `fix/...`).
  - [ ] Konvensi commit message & penghubungan tiket Linear (misal: `Fixes CS042-X`).
  - [ ] Penjadwalan standup berkala tim di Google Meet / Discord.

---

### Milestone 2: Modul CRUD Kasir & Pelatihan Baseline Model AI/DS

#### 3. [CS042-13: [FS - Daffa] Pembuatan REST API Transaksi Kasir, Kalkulasi Tarif & Integrasi DB](https://linear.app/factiven/issue/CS042-13/fs-daffa-pembuatan-rest-api-transaksi-kasir-kalkulasi-tarif-and)
- **Status:** Todo
- **Prioritas:** High
- **Tenggat Waktu:** 04 Desember 2026
- **Git Branch:** `feature/cs042-13-fs-daffa-pembuatan-rest-api-transaksi-kasir`
- **Labels:** `type:api`, `quest:main`, `track:fullstack`
- **Penanggung Jawab:**
  - **PIC:** Daffa Ramadhia Nova (FS)
  - **Reviewer:** Oldy Hamonangan (FS)
- **Deskripsi Pekerjaan:**  
  Mengembangkan endpoint REST API Express.js dengan konvensi URL baku (`/api/v1/...`) untuk mengelola pesanan, transaksi kasir, dan kalkulasi tagihan.
- **Checklist & Acceptance Criteria:**
  - [ ] Endpoint `POST /api/v1/orders` (pembuatan order baru kiloan/satuan).
  - [ ] Endpoint `GET /api/v1/orders` & `GET /api/v1/orders/:id` (riwayat & rincian pesanan).
  - [ ] Endpoint `POST /api/v1/transactions` (pembukuan pembayaran).
  - [ ] Validasi skema request menggunakan library validasi (misal Joi).
  - [ ] Data tersimpan persisten ke basis data PostgreSQL.

---

#### 4. [CS042-17: [All] Penyusunan Laporan Kemajuan Capstone (Progress Report Minggu 2)](https://linear.app/factiven/issue/CS042-17/all-penyusunan-laporan-kemajuan-capstone-progress-report-minggu-2)
- **Status:** Todo
- **Prioritas:** High
- **Tenggat Waktu:** 04 Desember 2026
- **Git Branch:** `feature/cs042-17-all-penyusunan-laporan-kemajuan-capstone`
- **Labels:** `type:docs`, `quest:main`
- **Penanggung Jawab:**
  - **Seluruh Anggota Tim (FS, AE, DS)**
  - **Koordinator:** Daffa Ramadhia Nova & Devano Abinaya Fathan
- **Deskripsi Pekerjaan:**  
  Menyusun dan mengumpulkan Laporan Kemajuan Capstone Minggu ke-2 sesuai template resmi Asah 2026 Dicoding-GoTo.
- **Checklist & Acceptance Criteria:**
  - [ ] Rekap kemajuan implementasi modul CRUD kasir & nota digital.
  - [ ] Rangkuman hasil evaluasi model Machine Learning (DS) dan NLP (AE).
  - [ ] Dokumentasi foto/screenshot progres dan kendala yang dihadapi.
  - [ ] Pengumpulan tepat waktu melalui portal Asah 2026.

---

### Milestone 3: Integrasi API Antar-Service, Dashboard & Cloud Live

#### 5. [CS042-21: [FS - Daffa & Oldy] Fitur Ekspor / Unduh Laporan Rekapitulasi Kas ke PDF (jsPDF)](https://linear.app/factiven/issue/CS042-21/fs-daffa-and-oldy-fitur-ekspor-unduh-laporan-rekapitulasi-kas-ke-pdf)
- **Status:** Todo
- **Prioritas:** High
- **Tenggat Waktu:** 12 Desember 2026
- **Git Branch:** `feature/cs042-21-fs-daffa-oldy-fitur-ekspor-unduh-laporan`
- **Labels:** `quest:main`, `track:fullstack`, `Feature`
- **Penanggung Jawab:**
  - **PIC:** Daffa Ramadhia Nova (FS) & Oldy Hamonangan (FS)
- **Deskripsi Pekerjaan:**  
  Mengembangkan fitur unduh laporan rekapitulasi kas harian/mingguan dalam bentuk dokumen PDF siap cetak (*print-ready*) menggunakan jsPDF.
- **Checklist & Acceptance Criteria:**
  - [ ] Tombol 'Unduh Laporan PDF' pada dasbor kasir.
  - [ ] File PDF terunduh rapi dengan kop resmi JB Laundry, tabel rincian transaksi, total kas masuk per metode bayar, dan ringkasan operasional.
  - [ ] Menangani kondisi tanpa transaksi dengan keterangan nihil transaksi yang informatif.

---

#### 6. [CS042-22: [All] Cloud Deployment ke Layanan Free-Tier (Vercel, Render, & PostgreSQL Cloud)](https://linear.app/factiven/issue/CS042-22/all-cloud-deployment-ke-layanan-free-tier-vercel-render-and-postgresql)
- **Status:** Todo
- **Prioritas:** Urgent
- **Tenggat Waktu:** 12 Desember 2026
- **Git Branch:** `feature/cs042-22-all-cloud-deployment-ke-layanan-free-tier`
- **Labels:** `type:api`, `quest:main`, `track:fullstack`
- **Penanggung Jawab:**
  - **Seluruh Anggota Tim (FS, AE, DS)**
  - **Koordinator Deployment:** Daffa Ramadhia Nova & Devano Abinaya Fathan
- **Deskripsi Pekerjaan:**  
  Mendeploy seluruh komponen sistem ke layanan cloud publik free-tier agar dapat diakses secara online oleh staf dan pemilik UMKM melalui browser ponsel dan laptop.
- **Checklist & Acceptance Criteria:**
  - [ ] Frontend React/Vite dideploy ke Vercel / Netlify / Cloudflare Pages.
  - [ ] Backend Express.js dan microservice FastAPI AI dideploy ke Render / Railway / Fly.io.
  - [ ] Database PostgreSQL terhubung di layanan cloud (Neon / Supabase).
  - [ ] Tautan demo daring publik aktif dan seluruh fitur utama (MVP) dapat dijalankan penuh tanpa kendala koneksi CORS.

---

### Milestone 4: Pengujian Menyeluruh (UAT), Dokumentasi & Final Demo UMKM

#### 7. [CS042-24: [All] Uji Coba Pengguna (UAT) & Pengisian Lembar Feedback bersama Pak Mujahidin (JB Laundry)](https://linear.app/factiven/issue/CS042-24/all-uji-coba-pengguna-uat-and-pengisian-lembar-feedback-bersama-pak)
- **Status:** Todo
- **Prioritas:** Urgent
- **Tenggat Waktu:** 20 Desember 2026
- **Git Branch:** `feature/cs042-24-all-uji-coba-pengguna-uat-pengisian-lembar`
- **Labels:** `type:testing`, `quest:main`
- **Penanggung Jawab:**
  - **Seluruh Anggota Tim (FS, AE, DS)**
  - **Koordinator UAT:** Daffa Ramadhia Nova (Lead)
- **Deskripsi Pekerjaan:**  
  Melaksanakan sesi User Acceptance Testing (UAT) dan demonstrasi prototipe MVP secara langsung kepada pemilik JB Laundry (Pak Mujahidin).
- **Checklist & Acceptance Criteria:**
  - [ ] Pemilik mencoba alur pembuatan pesanan kiloan & satuan selama 15–20 menit.
  - [ ] Pemilik memverifikasi kejelasan nota digital dan pengiriman rincian via WhatsApp.
  - [ ] Pemilik melihat dasbor rekapitulasi kas masuk otomatis dan mengunduh laporan PDF.
  - [ ] Pemilik mengisi lembar penilaian umpan balik (*feedback*) mengenai kemudahan antarmuka dan penghematan waktu rekap kas harian.

---

#### 8. [CS042-27: [All] Finalisasi Repositori GitHub & Persiapan Presentasi Final Capstone](https://linear.app/factiven/issue/CS042-27/all-finalisasi-repositori-github-and-persiapan-presentasi-final)
- **Status:** Todo
- **Prioritas:** High
- **Tenggat Waktu:** 20 Desember 2026
- **Git Branch:** `feature/cs042-27-all-finalisasi-repositori-github-persiapan`
- **Labels:** `type:docs`, `quest:main`
- **Penanggung Jawab:**
  - **Seluruh Anggota Tim (FS, AE, DS)**
  - **Fasilitator:** Daffa Ramadhia Nova & Devano Abinaya Fathan
- **Deskripsi Pekerjaan:**  
  Merapikan repositori kode sumber di GitHub dan menyiapkan seluruh materi presentasi serta rekaman demo untuk penilaian akhir capstone.
- **Checklist & Acceptance Criteria:**
  - [ ] Repositori GitHub terstruktur rapi dengan README informatif (arsitektur, panduan instalasi, tabel evaluasi model, data dictionary).
  - [ ] Tautan demo web aktif dan dapat diakses asesor publik.
  - [ ] Slide presentasi deck dan video demo alur kerja aplikasi siap dipresentasikan.
  - [ ] Pengumpulan seluruh berkas final melalui sistem pengumpulan Asah 2026.
