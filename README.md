# JB Laundry POS & Rekap Kas Otomatis (A26-CS042)

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Express.js](https://img.shields.io/badge/Express-4.21-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Prisma ORM](https://img.shields.io/badge/Prisma-6-2D3748?style=flat-square&logo=prisma&logoColor=white)](https://www.prisma.io/)

---

## 1. Deskripsi Singkat

JB Laundry POS & Rekap Kas Otomatis adalah aplikasi web kasir digital dan pembukuan kas harian yang dikembangkan untuk UMKM JB Laundry. Aplikasi ini mempermudah pencatatan pesanan kiloan maupun satuan, pembuatan nota digital, penerimaan pembayaran multi-metode (Cash, QRIS, Transfer BCA), serta rekapitulasi kas harian otomatis tanpa pencatatan manual di buku kas. Seluruh kode backend dan frontend telah dimigrasikan penuh ke **TypeScript**.

---

## 2. System Architecture Diagram

```mermaid
flowchart LR
    A["Frontend (React + Vite TS)"] -->|"REST API (Axios)"| B["Backend API (Express.js TS)"]
    B -->|"ORM (Prisma)"| C[("Database (PostgreSQL)")]
    B -->|"Server-to-Server (Axios)"| D["AI & DS Service (FastAPI)"]
```

> [!NOTE]
> Frontend berkomunikasi secara eksklusif dengan Backend Express (`/api/v1`). Akses ke microservice eksternal (AI WhatsApp Parser `/api/v1/parse-chat` dan model Data Science `/api/v1/predict-turnaround`, `/api/v1/predict-demand`) ditangani sepenuhnya oleh backend dengan mekanisme fallback lokal.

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

Skema basis data dikelola menggunakan Prisma ORM dan PostgreSQL yang terdiri dari 6 tabel:

| Nama Tabel | Fungsi & Keterangan |
| :--- | :--- |
| `users` | Data akun pengguna sistem kasir (Owner Pak Mujahidin & Staf Kasir). |
| `services` | Katalog tarif resmi JB Laundry (Kiloan & Satuan). |
| `orders` | Transaksi cucian kasir, estimasi selesai dari model DS, dan metadata chat WhatsApp. |
| `transactions` | Pembukuan pembayaran kasir (`CASH`, `QRIS`, `BCA_TRANSFER`). |
| `daily_cash_recap` | Rekapitulasi kas harian otomatis dan proyeksi beban order dari tim DS. |
| `ai_parsing_logs` | Persistensi riwayat pemanggilan layanan Gen AI WhatsApp Parser. |

Dokumentasi lengkap mengenai relasi tabel dan kamus data teknis dapat dilihat pada file [backend/prisma/ERD.md](./backend/prisma/ERD.md).

---

## 5. Cara Menjalankan Proyek (Getting Started)

### Backend
```bash
cd backend
npm install
cp .env.example .env
npx prisma generate
npx prisma db push
npm run prisma:seed
npm run dev
```
Backend berjalan pada `http://localhost:5000` (`npm run typecheck` untuk memeriksa tipe data TypeScript).

### Frontend
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```
Frontend berjalan pada `http://localhost:5173` (`npm run typecheck` untuk memeriksa tipe data TypeScript).

---

## 6. Endpoint Awal (`/api/v1`)

| Metode | Endpoint | Keterangan |
| :---: | :--- | :--- |
| `GET` | `/api/v1/health` | Pemeriksaan status aktif server gateway backend |
| `POST` | `/api/v1/ai/parse-whatsapp` | Ekstraksi pesan chat WhatsApp via gateway AI |
| `GET` | `/api/v1/services` | Pengambilan daftar katalog tarif layanan resmi |

---

## 7. Tim Full-Stack Developer

* **Daffa Ramadhia Nova** (`FS009B6Y0396`) — AI Full-Stack Developer
* **Oldy Hamonangan** (`FS009B6Y1413`) — AI Full-Stack Developer
