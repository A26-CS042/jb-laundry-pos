## Linear Issue Reference
Fixes CS042-XX: [Judul Issue / Release: development -> main]

---

## Summary of Changes
Ringkasan implementasi teknis pada Pull Request ini:
- 

---

## Architecture & Rubric Compliance Checklist
Pastikan seluruh kriteria penilaian wajib telah terpenuhi:
- [ ] **Decoupled Frontend & Backend:** Arsitektur terpisah secara independen.
- [ ] **Backend Gateway Pattern:** Frontend tidak mengakses microservice FastAPI AI/DS secara langsung.
- [ ] **Gen AI History Persistence:** Riwayat ekstraksi pesan WhatsApp tercatat persisten di tabel `ai_parsing_logs`.
- [ ] **Error & Fallback Handling:** Tersedia penanganan fallback lokal jika microservice AI/DS mengalami kendala jaringan atau offline.
- [ ] **Zero Emoji Compliance:** Seluruh kode, komentar, file dokumentasi, dan antarmuka mematuhi kebijakan zero emoji.

---

## Release Checklist (Khusus PR `development` -> `main`)
Isi bagian ini sebelum melakukan merge ke `main` untuk deployment production:
- [ ] CI (`Backend Validation` & `Frontend Build Verification`) seluruhnya hijau di `development`.
- [ ] Kontrak backend, frontend, dan `ai-service` sinkron (cek `docs/api-contract.md` bila ada perubahan endpoint/payload).
- [ ] Environment variable production terbaru sudah diatur di Vercel (`jblaundry-backend` Settings -> Environment Variables, mengacu ke `backend/.env.example`, termasuk `JWT_SECRET`, `CLIENT_ORIGIN`, `PUBLIC_WEB_URL`, `AUTH_COOKIE_SAMESITE`, `DATABASE_URL`, `FASTAPI_SERVICE_URL`).
- [ ] Migrasi Prisma baru di `backend/prisma/migrations/` sudah ditinjau aman untuk dijalankan otomatis oleh `npx prisma migrate deploy`.
- [ ] PR ke `main` di-merge oleh Vercel owner (`@DevanAbinaya`) menggunakan **Create a merge commit** (bukan squash/rebase oleh akun lain) agar deployment Vercel Hobby berjalan lancar.

---

## Verification & Testing Proof
Bukti pengujian teknis lokal di terminal / CI:
1. 
2. 

---

## Reviewer Sign-Off
- **Primary Contributor:** @username
- **Requested Reviewer:** @username
