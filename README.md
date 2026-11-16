# JB Laundry POS & Automated Cash Recap - Full-Stack System (A26-CS042)

[![Node.js](https://img.shields.io/badge/Node.js-24.x-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express.js](https://img.shields.io/badge/Express.js-4.21.x-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16.x-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Prisma ORM](https://img.shields.io/badge/Prisma_ORM-6.x-2D3748?style=flat-square&logo=prisma&logoColor=white)](https://www.prisma.io/)
[![React](https://img.shields.io/badge/React-18.x-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6.x-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4.x-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Axios](https://img.shields.io/badge/Axios-1.8.x-5A29E4?style=flat-square&logo=axios&logoColor=white)](https://axios-http.com/)
[![Joi Validation](https://img.shields.io/badge/Validation-Joi_17.x-2962FF?style=flat-square)](https://joi.dev/)

---

## 1. Executive Overview

Sistem Point-of-Sale (POS) dan Rekapitulasi Kas Otomatis JB Laundry adalah solusi digital berbasis web yang dirancang untuk mendigitalkan operasional kasir, pelacakan cucian pelanggan (kiloan dan satuan), nota digital WhatsApp, pembukuan kas masuk multi-metode (Cash, QRIS, Transfer BCA), serta otomasi rekapitulasi harian bagi pemilik UMKM (Pak Mujahidin).

Sistem ini mengadopsi arsitektur **Decoupled Full-Stack** berstandar enterprise dengan pola **Backend Gateway Pattern**. Seluruh interaksi antarmuka klien ke model Artificial Intelligence (WhatsApp Parser NLP) dan Data Science (Turnaround Time & Demand Prediction) disalurkan secara eksklusif melalui backend server-to-server untuk menjamin keamanan, integritas data, dan ketersediaan layanan yang tinggi.

> [!NOTE]
> Proyek ini dikembangkan oleh Tim Full-Stack Engineering Capstone **A26-CS042** dalam program Asah 2026 (Dicoding & GoTo).

---

## 2. System Architecture Diagram

```mermaid
flowchart LR
    subgraph ClientLayer ["Client Presentation Layer"]
        A["Browser Kasir / Admin<br/>(React.js + Vite + Tailwind CSS)"]
    end

    subgraph GatewayLayer ["Backend API Gateway Layer (Express.js)"]
        B["API Gateway Router<br/>(/api/v1)"]
        C["Joi Schema Validation<br/>(Request Sanitization)"]
        D["Error & Fallback Handler<br/>(Resilience Mechanism)"]
        E["Server-to-Server Axios<br/>(External Gateway Client)"]
    end

    subgraph PersistenceLayer ["Relational Persistence Layer"]
        F["Prisma ORM Engine"]
        G[("PostgreSQL Database<br/>6 Relational Tables")]
    end

    subgraph ExternalServices ["External Intelligence Layer (FastAPI)"]
        H["AI NLP WhatsApp Parser<br/>(Intent & NER Service)"]
        I["DS Turnaround Time Model<br/>(Target MAE < 4 Hours)"]
        J["DS Demand Prediction<br/>(Daily Load Forecast)"]
    end

    A -->|"HTTP REST API (Axios)<br/>Headers & Payloads"| B
    B --> C
    C --> F
    F --> G
    C --> E
    E -->|"S2S REST Call"| H
    E -->|"S2S REST Call"| I
    E -->|"S2S REST Call"| J
    E -.->|"Offline / Timeout Fallback"| D
    D -.->|"Fallback Response"| B
```

> [!IMPORTANT]
> Sesuai rubrik evaluasi Full-Stack, antarmuka pengguna (`frontend/`) tidak memiliki akses jaringan langsung ke microservice FastAPI (`:8000`). Seluruh komunikasi melewati gerbang backend Express (`:5000`) untuk logging, sanitasi, dan persistensi otomatis.

---

## 3. Repository Directory Structure

```text
.
|-- .github/
|   |-- workflows/
|   |   `-- ci-fullstack.yml           # GitHub Actions CI (Prisma & Build Validation)
|   `-- PULL_REQUEST_TEMPLATE.md       # Standard Enterprise PR Template
|-- backend/
|   |-- prisma/
|   |   |-- schema.prisma              # PostgreSQL Relational Schema (6 Models)
|   |   |-- seed.js                    # Seeder Akun Owner/Kasir & Tarif JB Laundry
|   |   `-- ERD.md                     # Entity Relationship Diagram & Data Dictionary
|   |-- src/
|   |   |-- config/                    # Environment, Prisma Singleton, Axios S2S
|   |   |-- middlewares/               # Joi Validation & Global Error Handler
|   |   |-- routes/v1/                 # Express API v1 Modular Routes
|   |   |-- services/                  # Business Logic & AI/DS Client Service
|   |   |-- utils/                     # Standardized Response Helpers
|   |   |-- validations/               # Joi Schemas (Order, Transaction, Service, Auth)
|   |   |-- app.js                     # Express Application Setup (Security & CORS)
|   |   `-- server.js                  # HTTP Server Entry Point
|   |-- .env.example
|   |-- package.json
|   `-- README.md                      # Backend Technical Guide
|-- frontend/
|   |-- src/
|   |   |-- components/ui/             # Modern UI Components (Button, Card, Badge, Input)
|   |   |-- lib/                       # Axios Client Instance & Classname Utilities
|   |   |-- App.jsx                    # Primary POS Interface & Live Gateway Monitor
|   |   |-- index.css                  # Tailwind CSS Directives
|   |   `-- main.jsx                   # React DOM Root Entry
|   |-- index.html
|   |-- tailwind.config.js
|   |-- vite.config.js
|   |-- .env.example
|   |-- package.json
|   `-- README.md                      # Frontend Technical Guide
|-- docs/
|   `-- reports/                       # Technical Progress Reports & Internal Issues
`-- README.md                          # Master Project Documentation
```

---

## 4. Database Schema Overview

Skema basis data relasional dikelola menggunakan Prisma ORM dengan PostgreSQL sebagai penyimpan data utama.

| Nama Model | Nama Tabel (`@@map`) | Keterangan & Cakupan Data |
| :--- | :--- | :--- |
| `User` | `users` | Akun pengguna sistem kasir (Owner Pak Mujahidin & Staf Kasir) dengan otentikasi kata sandi Bcrypt. |
| `Service` | `services` | Katalog tarif resmi JB Laundry (Kiloan: CKR, CKE, CKK; Satuan: Sprei, Bed Cover, Sepatu, Jas). |
| `Order` | `orders` | Transaksi cucian kasir, estimasi selesai dari model DS (target MAE < 4 jam), dan metadata chat WA. |
| `Transaction` | `transactions` | Pembukuan pembayaran kasir dengan metode valid: `CASH`, `QRIS`, atau `BCA_TRANSFER`. |
| `DailyCashRecap` | `daily_cash_recap` | Agregasi otomatis kas masuk harian dan penyimpanan proyeksi beban order besok hari. |
| `AiParsingLog` | `ai_parsing_logs` | **Persistensi riwayat layanan Gen AI** (teks mentah, intent, confidence, entities, flag fallback). |

> [!TIP]
> Rincian tipe data kolom, indeks, batasan integritas, dan diagram Mermaid visual dapat dilihat pada berkas [backend/prisma/ERD.md](./backend/prisma/ERD.md).

---

## 5. API Gateway Specifications (`/api/v1`)

Seluruh endpoint backend menggunakan format URL standar `/api/v1/<resource>` dan mengembalikan struktur respons JSON seragam:

```json
{
  "status": "success",
  "message": "Deskripsi hasil operasi",
  "data": {}
}
```

### Daftar Endpoint Utama

| Metode | Endpoint | Deskripsi | Aturan Validasi (Joi) |
| :---: | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Pemeriksaan kesiapan gateway server | Bebas autentikasi, status HTTP 200 |
| `POST` | `/api/v1/ai/parse-whatsapp` | Ekstraksi chat WA via AI Gateway | `raw_chat_text` wajib diisi, min 3 karakter |
| `GET` | `/api/v1/services` | Pengambilan katalog tarif layanan aktif | Filter `is_active: true`, sortir kategori |
| `POST` | `/api/v1/orders` | Pembuatan order baru kiloan/satuan | Kiloan: `weight_kg > 0`. Satuan: `quantity >= 1` |
| `POST` | `/api/v1/transactions` | Pembukuan pembayaran kasir | `payment_method` hanya `CASH`, `QRIS`, `BCA_TRANSFER` |

---

## 6. Getting Started & Installation Guide

### Prasyarat Sistem
* Node.js versi 20.x atau 24.x LTS
* npm versi 10.x ke atas
* Instance PostgreSQL (lokal atau cloud seperti Neon/Supabase)

### 1. Menjalankan Backend Gateway

```bash
# Masuk ke direktori backend
cd backend

# Instalasi dependensi
npm install

# Siapkan berkas environment
cp .env.example .env
# Sesuaikan DATABASE_URL di dalam berkas .env

# Generate Prisma Client & validasi skema
npx prisma format
npx prisma validate
npx prisma generate

# Sinkronisasi skema ke database dan jalankan seeder
npx prisma db push
npm run prisma:seed

# Jalankan server dalam mode pengembangan
npm run dev
```

Server backend akan aktif pada `http://localhost:5000`.

### 2. Menjalankan Frontend Application

```bash
# Buka terminal baru dan masuk ke direktori frontend
cd frontend

# Instalasi dependensi
npm install

# Siapkan berkas environment
cp .env.example .env

# Jalankan server pengembangan Vite
npm run dev
```

Aplikasi web kasir akan dapat diakses melalui browser pada `http://localhost:5173`.

---

## 7. Full-Stack Engineering Team

| Nama Anggota | ID Dicoding | Akun GitHub | Peran & Tanggung Jawab Utama |
| :--- | :--- | :--- | :--- |
| **Daffa Ramadhia Nova** | `FS009B6Y0396` | [@StrongGeo](https://github.com/StrongGeo) | **Lead AI Full-Stack Developer**<br/>Arsitektur Backend, Perancangan Skema PostgreSQL, API Gateway, Validasi Joi & Integrasi AI/DS |
| **Oldy Hamonangan** | `FS009B6Y1413` | - | **AI Full-Stack Developer**<br/>Arsitektur Frontend, Komponen UI Modern, Integrasi Client Axios & Peninjau Kode (Code Reviewer) |

---

## 8. License

Hak cipta dilindungi undang-undang. Dikembangkan untuk kepentingan pemenuhan Capstone Project Asah 2026 Dicoding Indonesia & GoTo.
