# JB Laundry POS & Rekap Kas Otomatis (A26-CS042)

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Express.js](https://img.shields.io/badge/Express-4.21-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Prisma ORM](https://img.shields.io/badge/Prisma-6-2D3748?style=flat-square&logo=prisma&logoColor=white)](https://www.prisma.io/)

---

## 1. Deskripsi Singkat & Tautan Produksi

JB Laundry POS & Rekap Kas Otomatis adalah aplikasi web kasir digital dan pembukuan kas harian yang dikembangkan untuk UMKM **JB Laundry** (Duren Sawit, Jakarta Timur). Aplikasi ini mempermudah pencatatan pesanan kiloan maupun satuan fleksibel, penerimaan antrean pick-up & chat pelanggan 2-arah lintas perangkat, pembuatan nota digital berkode lacak 8 karakter (`JBLXXXXX`), penerimaan pembayaran multi-metode (`CASH`, `QRIS`, `BCA_TRANSFER`), serta rekapitulasi kas harian otomatis lengkap dengan proyeksi beban 7 hari dan deteksi risiko *churn* pelanggan. Seluruh kode backend dan frontend dibangun penuh menggunakan **TypeScript**.

### Tautan Aplikasi Live & Repositori Terkait

| Komponen | Tautan | Keterangan |
| :--- | :--- | :--- |
| **Aplikasi Web Live (Frontend POS)** | https://jblaundry.com | React + Vite + TypeScript di Vercel (responsif Desktop & Mobile) |
| **Backend API Gateway** | https://backend.jblaundry.com | Express.js + Prisma + PostgreSQL Neon di Vercel (`GET /api/v1/health`) |
| **AI & DS Service (FastAPI)** | https://ai-ds.jblaundry.com | FastAPI microservice di Render (`GET /health`, Swagger UI `/docs`) |
| **Repositori AI Microservice** | https://github.com/A26-CS042/ai-service | Model Intent NLP, Customer Churn, Serving Forecasting & Hybrid RAG |
| **Repositori Data Science** | https://github.com/A26-CS042/data-science | Data primer, notebook EDA/cleaning, kamus data, metrik & bobot model |
| **Bobot Model ML (Google Drive)** | https://drive.google.com/drive/folders/1BSNUySDBWcM1BOaeoI5jhpW7mOwHipid | Berkas model `.joblib` (`reader` dibuka untuk `capstone@student.devacademy.id`) |

---

## 2. System Architecture Diagram

```mermaid
flowchart LR
    A["Frontend (React + Vite TS)"] -->|"REST API (Axios)"| B["Backend API (Express.js TS)"]
    B -->|"ORM (Prisma)"| C[("Database (PostgreSQL)")]
    B -->|"Server-to-Server (Axios)"| D["AI & DS Service (FastAPI)"]
```

> [!NOTE]
> Frontend berkomunikasi secara eksklusif dengan Backend Express (`/api/v1`). Akses ke microservice eksternal (AI WhatsApp Parser `/api/v1/parse-chat`, Chatbot RAG `/api/v1/chat`, dan model Data Science `/api/v1/predict-churn`, `/api/v1/predict-demand`) ditangani sepenuhnya oleh backend dengan mekanisme fallback lokal.

---

## 3. Repository Directory Structure

```text
.
├── backend/
│   ├── prisma/        # Skema PostgreSQL, ERD, dan data seed (TypeScript)
│   └── src/           # Server Express.js, routes, middlewares, validations, types
└── frontend/
    └── src/           # Aplikasi React.js (TSX), komponen UI, dan konfigurasi Axios
```

---

## 4. Database Schema

Skema basis data dikelola menggunakan Prisma ORM dan PostgreSQL yang terdiri dari 9 tabel:

| Nama Tabel | Fungsi & Keterangan |
| :--- | :--- |
| `users` | Data akun pengguna sistem kasir (Owner & Staf Kasir). |
| `services` | Katalog tarif per dimensi layanan (`LAUNDRY_TYPE` & `ADDITIONAL_SERVICE`, model 3-dimensi DS). |
| `settings` | Pengaturan bisnis, termasuk aturan pembulatan harga kiloan. |
| `orders` | Transaksi cucian kasir, kode lacak `tracking_code` 8 karakter, estimasi selesai (SLA/DS), dan metadata satuan/chat WA. |
| `transactions` | Pembukuan pembayaran kasir (`CASH`, `QRIS`, `BCA_TRANSFER`) beserta dukungan `idempotency_key`. |
| `ai_parsing_logs` | Persistensi riwayat pemanggilan layanan Gen AI (parser WA & draf pesan). |
| `pickup_requests` | Antrean permintaan pick-up lintas perangkat dari halaman `/pickup` atau eskalasi chat. |
| `chat_threads` | Sesi percakapan chat pelanggan 2-arah beserta status jeda/aktif AI (`ai_enabled`). |
| `chat_messages` | Riwayat pesan pelanggan, asisten AI, dan balasan admin per sesi. |

Dokumentasi teknis dan operasional lengkap:
- Design mockup : [docs/Mockup_JB_Laundry.png](./docs/Mockup_JB_Laundry.png)
- Relasi tabel & kamus data database: [backend/prisma/ERD.md](./backend/prisma/ERD.md)
- Kontrak API lengkap: [docs/api-contract.md](./docs/api-contract.md)
- Panduan Pengguna Ringkas (User Manual): [docs/USER_MANUAL_JB_LAUNDRY.md](./docs/USER_MANUAL_JB_LAUNDRY.md) & [docs/User_Manual_JB_Laundry_A26_CS042.pdf](./docs/User_Manual_JB_Laundry_A26_CS042.pdf)
- Hasil Pengujian Blackbox: [docs/Pengujian_Blackbox_Frontend_JB_Laundry_A26_CS042.pdf](./docs/Pengujian_Blackbox_Frontend_JB_Laundry_A26_CS042.pdf)
- Protokol Uji Coba & Lembar Feedback UAT UMKM: [docs/UAT_CHECKLIST_DAN_LEMBAR_FEEDBACK_UMKM.md](./docs/UAT_CHECKLIST_DAN_LEMBAR_FEEDBACK_UMKM.md) & [docs/Lembar_Feedback_UAT_JB_Laundry_A26_CS042.pdf](./docs/Lembar_Feedback_UAT_JB_Laundry_A26_CS042.pdf)

---

## 5. Cara Menjalankan Proyek (Getting Started)

### Backend
```bash
cd backend
npm install
cp .env.example .env
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run dev
```
Backend berjalan pada `http://localhost:5000` (`npm run typecheck` untuk memeriksa tipe data TypeScript, `npm test` untuk unit test).

### Frontend
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```
Frontend berjalan pada `http://localhost:5173` (`npm run typecheck` untuk memeriksa tipe data TypeScript).

---

## 6. Ringkasan Endpoint (`/api/v1`)

| Metode | Endpoint | Keterangan |
| :---: | :--- | :--- |
| `GET` | `/api/v1/health` | Pemeriksaan liveness cepat server gateway backend |
| `GET` | `/api/v1/health/ready` | Probe readiness database PostgreSQL (dan opsi `?check_ai=true`) |
| `POST` | `/api/v1/auth/login` | Autentikasi kasir/owner (`STAFF` & `OWNER`) via cookie `HttpOnly` / Bearer |
| `POST` | `/api/v1/ai/parse-whatsapp` | Ekstraksi pesan chat WhatsApp via gateway AI |
| `POST` | `/api/v1/ai/draft-message` | Generator draf pesan WA kontekstual via gateway AI/LLM |
| `POST` | `/api/v1/ai/predict-churn` | Prediksi risiko churn pelanggan via gateway AI/DS |
| `POST` | `/api/v1/chat` | Proxy chatbot pelanggan multi-turn, Adaptive FAISS RAG & persistensi thread |
| `GET` / `PATCH` | `/api/v1/chat/sessions/:sessionId` | Polling & pembaruan status baca chat widget pelanggan |
| `GET` / `POST` / `PATCH` | `/api/v1/chat-inbox` | Inbox chat 2-arah & kendali takeover AI untuk kasir/owner |
| `POST` / `GET` / `PATCH` / `DELETE` | `/api/v1/pickups` | Antrean permintaan pick-up lintas perangkat |
| `GET` / `PATCH` | `/api/v1/services` & `/api/v1/settings` | Katalog tarif 3-dimensi & aturan pembulatan harga |
| `POST` / `GET` / `PATCH` | `/api/v1/orders` | Pembuatan pesanan, pelacakan kode `JBLXXXXX`, dan lifecycle status |
| `GET` | `/api/v1/orders/track/:code` | Pelacakan publik status pesanan bebas PII (`JBLXXXXX` / UUID) |
| `GET` | `/api/v1/orders/:id/receipt` | Nota digital publik (nomor HP disamarkan + rincian item satuan) |
| `GET` | `/api/v1/orders/:id/whatsapp-link` | Tautan `wa.me` berisi ringkasan nota untuk kasir |
| `GET` | `/api/v1/dashboard/*` | Rekap kas masuk, tren omzet, distribusi layanan, dan proyeksi beban 7 hari |
| `GET` | `/api/v1/reports/cash` | Data laporan rekap kas harian/mingguan siap cetak PDF |
| `GET` / `POST` | `/api/v1/transactions` | Pencatatan & ledger pembayaran Cash / QRIS / Transfer BCA |
| `GET` | `/api/v1/customers` | Daftar pelanggan & agregasi 11 fitur RFM prediksi churn |

Kontrak request/response lengkap: [docs/api-contract.md](./docs/api-contract.md).

---

## 7. Tim Capstone A26-CS042

| ID Peserta | Nama Lengkap | Learning Path | Peran Utama |
| :--- | :--- | :--- | :--- |
| `FS009B6Y0396` | Daffa Ramadhia Nova | Full-Stack Developer | Project Leader, Backend Express.js, Prisma/PostgreSQL, Cloud Deployment, User Manual |
| `FS009B6Y1413` | Oldy Hamonangan | Full-Stack Developer | Frontend React + TypeScript + Tailwind CSS, UI/UX Figma, Integrasi API, Ekspor PDF |
| `DS009B6Y0942` | M. Khamim Ma'ruf | Data Science | Data Wrangling, Feature Engineering 11 Fitur RFM Churn, Model Demand Forecasting |
| `DS009B6Y1302` | Nabil Muhammad Ramadhan | Data Science | EDA Pola Transaksi, Kamus Data 3-Dimensi, Spesifikasi Metrik Dasbor & Project Brief |
| `AE009B6Y0429` | Devano Abinaya Fathan | Artificial Intelligence | Arsitektur FastAPI Microservice, Hybrid FAISS RAG, LLM Integration & Manajemen Linear |
| `AE009B6Y1183` | Muhammad Ilham Fadly | Artificial Intelligence | Korpus Chat WA, Pelatihan Model Intent NLP & Customer Churn, Guardrail OOD |
