## Linear Issue Reference
Fixes CS042-6: [FS - Daffa] Perancangan Skema Database PostgreSQL & Setup Repositori Express

---

## Summary of Changes
Ringkasan implementasi teknis pada Pull Request ini:
- **Decoupled Architecture:** Inisialisasi struktur repositori terpisah antara `frontend/` (React Vite + Tailwind CSS) dan `backend/` (Node.js Express API v1).
- **PostgreSQL Relational Schema (Prisma ORM):** Perancangan 5 tabel utama (`users`, `services`, `orders`, `transactions`, `daily_cash_recap`) serta 1 tabel log inferensi Gen AI (`ai_parsing_logs`) pada `backend/prisma/schema.prisma`.
- **Database ERD & Seeder:** Penyusunan dokumentasi `backend/prisma/ERD.md` (diagram Mermaid & kamus data teknis) serta script seeder `backend/prisma/seed.js` untuk akun Owner/Kasir dan katalog tarif resmi JB Laundry.
- **Request Validation (Joi):** Implementasi skema validasi input untuk pesanan kiloan (wajib berat > 0 kg), pesanan satuan (kuantitas >= 1), pembayaran (CASH, QRIS, BCA_TRANSFER), dan parser WhatsApp.
- **Server-to-Server Axios Gateway Client:** Konfigurasi klien Axios backend ke FastAPI AI/DS dengan penanganan timeout dan graceful fallback offline.

---

## Architecture & Rubric Compliance Checklist
Pastikan seluruh kriteria penilaian wajib telah terpenuhi:
- [x] **Decoupled Frontend & Backend:** Arsitektur terpisah secara independen.
- [x] **Backend Gateway Pattern:** Frontend tidak mengakses microservice FastAPI AI/DS secara langsung.
- [x] **Gen AI History Persistence:** Riwayat ekstraksi pesan WhatsApp tercatat persisten di tabel `ai_parsing_logs`.
- [x] **Error & Fallback Handling:** Tersedia penanganan fallback lokal jika microservice AI/DS mengalami kendala jaringan atau offline.
- [x] **Zero Emoji Compliance:** Seluruh kode, komentar, file dokumentasi, dan antarmuka mematuhi kebijakan zero emoji.

---

## Verification & Testing Proof
Bukti pengujian teknis lokal di terminal:
1. `npx prisma validate` & `npx prisma format` lulus validasi 100%.
2. `npx prisma generate` sukses menghasilkan Prisma Client v6.
3. `GET /api/v1/health` mengembalikan status HTTP 200 OK dengan format standar respons JSON.
4. Uji validasi negatif Joi sukses menolak berat cucian minus dan metode pembayaran di luar ketentuan.
5. Uji parser WhatsApp berhasil memicu fallback parser lokal dan mengekstrak entitas tanpa error sistemik.

---

## Reviewer Sign-Off
- **Primary Contributor:** Daffa Ramadhia Nova (@StrongGeo)
- **Requested Reviewer:** Oldy Hamonangan (@OldyHamonangan)
