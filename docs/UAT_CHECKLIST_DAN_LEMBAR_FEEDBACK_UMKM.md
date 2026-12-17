# Checklist Uji Coba Pengguna (UAT) & Lembar Feedback UMKM — JB Laundry

**Proyek:** JB Laundry POS & Rekap Kas Otomatis (`A26-CS042`)  
**Mitra UMKM:** JB Laundry — Duren Sawit, Jakarta Timur  
**PIC Mitra / Penguji Utama:** Bapak Mujahidin  
**Koordinator UAT:** Daffa Ramadhia Nova (`FS009B6Y0396`)  
**Tiket Terkait:** `CS042-24` (Induk UAT), `CS042-96` (FS-Oldy), `CS042-97` (DS-Khamim), `CS042-98` (DS-Nabil), `CS042-99` (AE-Devano), `CS042-100` (AE-Ilham)

---

## 1. Catatan Sesi UAT Live & Feedback Awal UMKM (17 Desember 2026)

Sebelum sesi uji coba penuh selama 15–20 menit ditutup dengan tanda tangan lembar feedback, telah dilakukan peninjauan langsung antarmuka Form Pick-Up dan Kasir POS bersama Pemilik JB Laundry (**Bapak Mujahidin**) pada **17 Desember 2026 pukul 19.45–19.59 WIB** melalui preview screenshot.

### Umpan Balik Mitra yang Diterima & Tindak Lanjut Teknis

| No | Masukan Asli Bapak Mujahidin (Owner JB Laundry) | Area Sistem | Status Perbaikan & Referensi |
| --- | --- | --- | --- |
| 1 | Item `Kemeja` pada daftar isi pakaian di Form Pick-Up diubah menjadi `Kemeja / Koko`. | Form Pick-Up (`/pickup`) | Selesai (`PR #42` — `pickupAi.ts`) |
| 2 | Harga item satuan di kasir **jangan dipatok/dikunci fix**, melainkan diberi kotak ketik harga manual opsional sesuai jenis barang dan kesepakatan. | Kasir POS (`/kasir`) & Timbang Pick-Up (`/antrean-pickup`) | Selesai (`PR #42` — `SatuanItemsCard.tsx`, `CashierPosPage.tsx`, `AntreanPickUpPage.tsx`) |
| 3 | Item `Bed Cover` dan `Selimut` perlu pilihan ukuran `K` (Kecil), `B` (Besar), `J` (Jumbo) sebelum/bersamaan dengan kotak harga manual (contoh: `Bed Cover [K] - Rp28.000`). | Kasir POS, Form Pick-Up, Nota Digital & WA | Selesai (`PR #42` + validasi/track/WA `PR #43`) |
| 4 | Item `Sprei` diberi ketik manual jumlah **Sarung Bantal** (ditulis lengkap "Sarung Bantal", tanpa singkatan `SB`) dan pilihan **Sprei Biasa / Rample** serta harga manual (acuan outlet: s.d. 4 sarung bantal Rp15.000; s.d. 8 sarung bantal atau Sprei Rample maks. 4 sarung bantal Rp20.000). | Kasir POS, Form Pick-Up, Nota Digital & WA | Selesai (`PR #42` + tanpa batas maksimum `pillowcase_count` di `PR #43`) |
| 5 | Sinkronisasi chat pelanggan `/` dan form pick-up `/pickup` harus langsung masuk ke perangkat Kasir/Owner (tidak tersimpan lokal di browser pengirim). | Frontend + Backend Prisma/Express | Selesai (`PR #38` — `CS042-101`, terdeploy ke `main` di `PR #41`) |

---

## 2. Protokol Pengujian Langsung UAT (Durasi 15–20 Menit)

Pengujian dilakukan langsung pada aplikasi produksi `https://jblaundry.com` dengan akun `OWNER` / `STAFF` produksi.

### Skenario A — Operasional Kasir Kiloan, Satuan v2 & Nota Digital (`CS042-24`, `CS042-96`)
1. Login sebagai kasir/owner di `https://jblaundry.com/login`.
2. Buat 1 pesanan **Kiloan** (mis. Cuci Komplit Reguler 3,5 kg + Treatment) dengan pembayaran **DP**.
3. Buat 1 pesanan **Satuan / Campuran** memilih `Bed Cover [K]` harga manual `Rp28.000` dan `Sprei Biasa` dengan jumlah Sarung Bantal custom (`Rp15.000`).
4. Buka tautan **Nota Digital** (`/nota/:orderId`) dari HP lain: pastikan rincian item satuan tampil akurat, nomor HP pelanggan tersamarkan, dan alamat/catatan internal tidak bocor.
5. Uji kirim nota via tombol **WhatsApp** dan cek **Kode Lacak 8 karakter (`JBLXXXXX`)** di halaman utama `https://jblaundry.com`.

### Skenario B — Form Pick-Up Lintas HP & Chatbot Pelanggan (`CS042-99`, `CS042-100`)
1. Dari HP pelanggan (tanpa login), buka `https://jblaundry.com/pickup`, isi nama, nomor WA, lokasi `Pos Wisma Sani`, tambah `Kemeja / Koko` & `Bed Cover [K]`, lalu kirim.
2. Dari HP/laptop Kasir, buka `/antrean-pickup`: pastikan antrean muncul dalam beberapa detik, proses ke **Timbang & Buat Nota**.
3. Dari HP pelanggan, kirim pesan di **Asisten Chat** (`/`) menanyakan tarif & status cucian (kode `JBLXXXXX`); cek balasan AI, lalu balas manual dari `/ai-intent` dan pastikan AI otomatis jeda.
4. Uji tempel 2–3 contoh chat asli pelanggan JB Laundry ke tab **WhatsApp Parser AI** di `/ai-intent` lalu klik **Terapkan ke Kasir**.

### Skenario C — Dasbor Rekap Kas, Forecasting & Churn (`CS042-97`, `CS042-98`)
1. Buka `/rekap-kas` sebagai `OWNER`, cocokkan total **Kas Masuk Hari Ini** (Cash, QRIS, Transfer BCA) terhadap transaksi DP & lunas yang baru dicatat vs buku fisik.
2. Klik **Unduh Laporan PDF** dan periksa keterbacaan tabel harian, ringkasan metode bayar, dan sisa tagihan (`Outstanding`).
3. Tinjau kartu **Proyeksi Beban Kerja 7 Hari** dan daftar **Pelanggan Berisiko Churn** bersama Pak Mujahidin untuk menilai relevansi terhadap kondisi nyata outlet.

---

## 3. Checklist Verifikasi Acceptance Criteria (`CS042-24`)

- [x] *Pre-UAT UI & Tarif Verification:* Penyesuaian istilah `Kemeja / Koko`, harga satuan manual, ukuran `K/B/J`, dan variasi Sprei/Sarung Bantal sudah diverifikasi dan diterapkan.
- [ ] Pemilik mencoba langsung alur pembuatan pesanan kiloan & satuan v2 selama 15–20 menit pada live deploy `https://jblaundry.com`.
- [ ] Pemilik memverifikasi kejelasan nota digital (tampilan HP), kode lacak `JBLXXXXX`, dan pengiriman rincian via WhatsApp.
- [ ] Pemilik melihat dasbor rekapitulasi kas masuk otomatis (`/rekap-kas`) dan mengunduh laporan PDF.
- [ ] Pemilik mengisi lembar penilaian umpan balik di Bagian 4 di bawah ini.

---

## 4. Lembar Umpan Balik Mitra UMKM (Diisi saat Sesi Penutupan UAT)

| Aspek Penilaian | Skala (1 = Sangat Sulit / Kurang, 5 = Sangat Mudah / Membantu) | Catatan / Komentar Bapak Mujahidin |
| --- | :---: | --- |
| 1. Kemudahan input pesanan kiloan & satuan (ukuran `K/B/J`, Sprei & harga manual) | `[ 1 ] [ 2 ] [ 3 ] [ 4 ] [ 5 ]` | |
| 2. Kejelasan tampilan Nota Digital & teks pesan WhatsApp untuk pelanggan | `[ 1 ] [ 2 ] [ 3 ] [ 4 ] [ 5 ]` | |
| 3. Kecocokan & kejelasan Rekap Kas Harian serta Laporan PDF vs buku fisik | `[ 1 ] [ 2 ] [ 3 ] [ 4 ] [ 5 ]` | |
| 4. Kegunaan Antrean Pick-Up lintas HP, Chat AI & Parser Chat WhatsApp | `[ 1 ] [ 2 ] [ 3 ] [ 4 ] [ 5 ]` | |
| 5. Kegunaan Prediksi Beban Kerja 7 Hari & Daftar Pelanggan Churn untuk operasional | `[ 1 ] [ 2 ] [ 3 ] [ 4 ] [ 5 ]` | |

**Estimasi penghematan waktu rekap kas harian dibanding pencatatan manual sebelumnya:**  
`........................................................................................`

**Saran lanjutan (bila ada):**  
`........................................................................................`

**Pengesahan UAT:**  
- Nama Penguji (Mitra UMKM): **Bapak Mujahidin** (Pemilik JB Laundry)  
- Tanggal Sesi UAT: `____ Desember 2026`  
- Tanda Tangan / Persetujuan: `________________________`  
- Perwakilan Tim Capstone `A26-CS042`: `________________________`
