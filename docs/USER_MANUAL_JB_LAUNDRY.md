# Panduan Pengguna Ringkas (User Manual) — JB Laundry POS

**Mitra UMKM:** JB Laundry (Kavling Agraria No. 62 RT 002 RW 016, Duren Sawit, Jakarta Timur)  
**Pemilik / PIC:** Bapak Mujahidin  
**Alamat Aplikasi Live:** `https://jblaundry.com`  
**Versi Dokumen:** 1.0 (17 Desember 2026) — Tim Capstone A26-CS042 (Asah 2026)

---

## 1. Pengenalan Aplikasi & Daftar Halaman

Aplikasi web **JB Laundry POS & Rekap Kas Otomatis** dirancang agar operasional kasir, penerimaan pesanan pick-up/WhatsApp, pengiriman nota digital ke pelanggan, dan pembukuan kas harian dapat dilakukan langsung dari HP maupun laptop tanpa perlu mencatat ulang di buku tulis.

### Akses Publik vs Staf vs Pemilik Outlet

| Peran | Cara Akses | Halaman / Menu yang Dapat Dibuka |
| --- | --- | --- |
| **Pelanggan** | Buka `https://jblaundry.com` tanpa login | Beranda Pelanggan & Lacak Cucian (`/`), Asisten Chat Widget (`/`), Form Pick-Up (`/pickup`), Nota Digital (`/nota/:orderId`) |
| **Staf Kasir (`STAFF`)** | Login di `/login` | Kasir POS (`/kasir`), Antrean Pick-Up (`/antrean-pickup`), Chat Pelanggan & AI WhatsApp Parser (`/ai-intent`), Daftar Pesanan (`/pesanan`), Riwayat Pembayaran (`/riwayat-pembayaran`) |
| **Pemilik (`OWNER`)** | Login di `/login` | Semua menu Kasir, ditambah **Dasbor & Rekap Kas** (`/rekap-kas`), **Ekspor Laporan PDF**, dan **Pengaturan Tarif & Pembulatan** (`/pengaturan-tarif`) |

---

## 2. Login & Keamanan Akun (`/login`)

1. Buka `https://jblaundry.com/login` dari browser HP atau laptop kasir.
2. Masukkan **Alamat Email** dan **Kata Sandi** sesuai peran (`STAFF` atau `OWNER`).
3. Centang **Tetap masuk di perangkat ini (7 hari)** hanya jika memakai perangkat pribadi atau tablet kasir outlet yang aman; jangan centang jika meminjam perangkat umum.
4. Klik **Masuk**. Sistem otomatis mengarahkan ke halaman kasir.
5. Jika sesi berakhir (`401`), sistem meminta login ulang agar data transaksi dan rekap kas tetap terlindungi.

---

## 3. Operasional Kasir Harian (`/kasir` & `/pesanan`)

### 3.1 Membuat Pesanan Kiloan / Campuran / Satuan di Kasir (`/kasir`)

1. **Isi Data Pelanggan:** Masukkan nama pelanggan dan nomor WhatsApp (awalan `08xx` atau `+628xx`). Alamat jemput dan catatan khusus cucian bersifat opsional.
2. **Pilih Jenis Layanan & Kecepatan:**
   - **Cuci + Setrika Lengkap (Komplit):** `Reguler` (72 jam), `Express` (24 jam), `Kilat` (12 jam).
   - **Cuci Saja:** tersedia paket `Reguler` (48 jam), `Express`, `Kilat`.
   - **Setrika Saja (Khusus):** `Reguler`, `Express`, `Kilat`.
   - **Treatment Noda / Khusus:** aktifkan bila ada noda membandel atau perlakuan khusus.
3. **Masukkan Berat Kiloan (kg):** Ketik berat hasil timbang (maksimal 50 kg per nota). Sistem otomatis menghitung subtotal dengan aturan pembulatan yang aktif (misalnya bulat ke Rp1.000 terdekat).
4. **Input Item Satuan & Dry Clean (Jika Ada):**
   - Pilih item satuan (`Kemeja / Koko`, `Celana`, `Jas`, `Gaun / Gamis`, `Sprei`, `Bed Cover`, `Selimut`, `Gorden`, `Tas`, `Sepatu`) atau item pada bagian Dry Clean.
   - Ketik **harga manual per item** secara fleksibel sesuai kondisi bahan/ukuran.
   - Khusus **Bed Cover** & **Selimut**: wajib pilih ukuran **`K` (Kecil)**, **`B` (Besar)**, atau **`J` (Jumbo)** lalu isi harga satuan.
   - Khusus **Sprei**: pilih jenis **`Biasa`** atau **`Rample`**, isi **jumlah Sarung Bantal** (fleksibel sesuai bawaan pelanggan), lalu ketik harga (acuan umum outlet: Sprei + s.d. 4 Sarung Bantal Rp15.000; s.d. 8 Sarung Bantal atau Sprei Rample maks. 4 Sarung Bantal Rp20.000).
5. **Catat Pembayaran Awal:**
   - Pilih status bayar **Lunas**, **DP / Cicil** (isi nominal yang dibayar), atau **Belum Bayar**.
   - Pilih metode pembayaran: **Tunai (`CASH`)**, **QRIS**, atau **Transfer BCA (`BCA_TRANSFER`)**.
6. Klik **Simpan Pesanan / Terbitkan Nota**. Nomor nota (`JBL-YYYYMMDD-NNN`) dan **Kode Lacak 8 Karakter (`JBLXXXXX`)** otomatis dibuat.

### 3.2 Memperbarui Status Cucian & Melunasi Cicilan (`/pesanan`)

1. Buka menu **Pesanan** (`/pesanan`), cari cucian berdasarkan nama, nomor HP, nomor nota, atau kode lacak `JBLXXXXX`.
2. Ubah status progres cucian secara berurutan:
   - **`Diterima` (`RECEIVED`)** -> **`Diproses` (`PROCESSING`)** -> **`Siap Diambil` / `Siap Diantar` (`READY`)** -> **`Selesai` (`COMPLETED`)**.
   - Jika salah klik, status masih dapat dikembalikan satu langkah sebelum selesai.
3. Jika pesanan belum lunas, klik tombol **Catat Pembayaran / Pelunasan** di detail pesanan, pilih metode bayar dan nominal sisa tagihan. Status pembayaran otomatis berubah menjadi **Lunas (`PAID`)**.
4. Khusus `OWNER` (atau dengan persetujuan owner), pesanan belum lunas dapat diselesaikan dengan catatan alasan bila diperlukan, atau dibatalkan sebelum ada transaksi pembayaran masuk.

---

## 4. Antrean Pick-Up Lintas Perangkat & Chat Pelanggan (`/antrean-pickup` & `/ai-intent`)

### 4.1 Menangani Permintaan Pick-Up dari Pelanggan (`/antrean-pickup`)

1. Pelanggan yang mengisi form di `https://jblaundry.com/pickup` (memilih lokasi `Pos Wisma Sani`, `Antar ke Outlet`, atau `Alamat Rumah`, wadah cucian, checklist potong kiloan seperti `Kemeja / Koko`, `Kaos`, `Daleman`, serta item satuan jika ada) akan **otomatis masuk secara real-time** ke halaman **Antrean Pick-Up** (`/antrean-pickup`) kasir.
2. Catatan penting operasional: daftar **Isi pakaian** di Form Pick-Up (`Kemeja / Koko`, `Kaos`, `Daster`, `Daleman`, dll.) murni **penghitung jumlah potong kiloan** agar tidak ada pakaian hilang — tidak ada satu pun yang otomatis menambah tarif satuan sebelum ditimbang kasir.
3. Klik **Mulai Jemput** (`Menunggu Jemput`) -> **Tandai Menunggu Timbang** saat cucian tiba di outlet -> klik **Timbang & Buat Nota** untuk mengisi berat aktual (kg), verifikasi harga satuan, dan menerbitkan nota resmi ke `/kasir` / `/pesanan`.

### 4.2 Chat Pelanggan 2-Arah & Parser WhatsApp AI (`/ai-intent`)

1. **Tab Chat Web Pelanggan:** Pesan pelanggan dari widget **Asisten Chat** di halaman utama (`/`) tersimpan ke server sehingga tampil di `/ai-intent` pada HP/laptop kasir mana pun.
   - Secara default Asisten Chat AI aktif membalas pertanyaan tarif, status cucian, FAQ outlet, dan mengarahkan ke form pick-up.
   - Jika kasir/owner membalas langsung dari `/ai-intent`, **AI otomatis terjeda (`ai_enabled = false`)** agar balasan bot tidak bertabrakan dengan admin. Aktifkan kembali sakelar AI jika percakapan sudah selesai ditangani.
   - Jika pelanggan belum sempat isi form pick-up, klik **Pindahkan ke Antrean Pick-Up** dari panel thread chat.
2. **Ekstraksi Chat WhatsApp AI (`WhatsApp Parser`):** Tempel teks chat pemesanan dari WhatsApp pelanggan, klik **Ekstrak dengan AI**, periksa hasil pengisian otomatis layanan/berat/nama, lalu klik **Terapkan ke Kasir** untuk membuka form `/kasir` yang sudah terisi.

---

## 5. Nota Digital, Kode Lacak & Pengiriman WhatsApp

1. Setelah nota diterbitkan, kasir memiliki dua opsi pengiriman cepat ke WhatsApp pelanggan:
   - **Kirim WhatsApp Standar:** membuka tautan `wa.me` berisi nomor nota, **Kode Lacak (`JBLXXXXX`)**, rincian layanan/item satuan, total tagihan, status bayar, estimasi selesai, dan tautan **Nota Digital** (`https://jblaundry.com/nota/:orderId`).
   - **Buat Draf Pesan AI Kontekstual:** pilih konteks **Konfirmasi Order**, **Siap Diambil**, **Pengingat Pembayaran**, atau **Sapaan Pelanggan Lama (`Churn Winback`)** lalu salin/buka via WhatsApp.
2. **Keamanan Nota Publik:** Tautan nota publik menyamarkan nomor HP (`0812****0001`) dan tidak menampilkan alamat penjemputan, catatan internal kasir, maupun teks chat mentah. Pelanggan juga bisa langsung menekan **Unduh Nota PDF**.
3. **Pelacakan Pelanggan di `/`:** Pelanggan cukup memasukkan **Kode Lacak 8 karakter** (contoh: `JBL7K9M2`) di halaman utama `https://jblaundry.com` untuk melihat progres cucian secara aman tanpa login.

---

## 6. Panduan Khusus Pemilik Outlet (`/rekap-kas`, `/riwayat-pembayaran`, `/pengaturan-tarif`)

### 6.1 Dasbor & Laporan Rekap Kas (`/rekap-kas`)

- **Pemisahan Metrik Keuangan (Akuntansi Kas vs Order):**
  - **Kas Masuk (Cash Basis):** total uang yang benar-benar diterima pada periode terpilih (dihitung dari waktu pembayaran `paid_at`, termasuk pelunasan cicilan dari order hari sebelumnya). Rincian dipisah per metode: **Tunai**, **QRIS**, dan **Transfer BCA**.
  - **Total Omzet Order (Order Basis):** nilai total tagihan dari seluruh pesanan non-batal yang dibuat pada periode tersebut.
  - **Sisa Tagihan / Piutang (`Outstanding`):** total selisih tagihan dari pesanan aktif yang belum lunas.
- **Proyeksi Beban Kerja 7 Hari:** menampilkan estimasi berat cucian harian (kg), jumlah transaksi, dan proyeksi omzet berdasarkan model *Demand Forecasting* Data Science (termasuk indikasi hari ramai/sepi untuk mengatur jadwal staf & deterjen).
- **Pelanggan Berisiko Churn:** menampilkan daftar pelanggan yang mulai jarang mencuci berdasarkan 11 fitur RFM beserta probabilitas risiko churn (`HIGH`/`MEDIUM`/`LOW`) dan tombol **Kirim Sapaan WA** untuk promo penjemputan kembali.
- **Ekspor / Unduh Laporan Rekap Kas PDF:** pilih rentang tanggal (`Harian`, `7 Hari`, `30 Hari`, atau rentang kustom), lalu klik **Unduh Laporan PDF** untuk mengarsipkan atau mencetak buku kas resmi.

### 6.2 Riwayat Pembayaran / Ledger (`/riwayat-pembayaran`)

Menampilkan daftar transaksi pembayaran masuk yang tercatat secara kronologis (lengkap dengan filter metode pembayaran, rentang tanggal WIB, serta nama kasir yang mencatat). Berguna untuk mencocokkan mutasi rekening BCA, settlement QRIS, dan laci kas tunai saat tutup toko.

### 6.3 Pengaturan Tarif & Pembulatan (`/pengaturan-tarif`)

Pemilik outlet dapat mengubah nominal tarif layanan kiloan per kg (`Reguler`, `Express`, `Kilat`, `Cuci Saja`, `Setrika Saja`, `Treatment`), mengubah estimasi durasi SLA (jam), menonaktifkan/mengaktifkan layanan non-dasar, serta mengatur **Aturan Pembulatan Harga** (`Terdekat / NEAREST` atau `Ke Bawah / FLOOR` per kelipatan Rupiah). Perubahan tarif hanya berlaku untuk pesanan baru dan **tidak mengubah nilai nota lama** yang sudah tercetak.

---

## 7. Pemecahan Masalah Ringkas (Troubleshooting)

| Kendala | Penyebab Umum & Langkah Penanganan |
| --- | --- |
| Halaman kasir kembali ke layar `/login` | Sesi login berakhir atau cookie dibersihkan browser. Login ulang dengan akun `STAFF`/`OWNER`. |
| Fitur AI (Parser WA / Draf Pesan / Prediksi 7 Hari) terasa lambat sesaat | Server AI (`ai-ds.jblaundry.com` di Render free-tier) sedang bangun dari mode sleep. Tunggu beberapa detik lalu ulangi; jika sedang offline, backend tetap otomatis memakai mode fallback agar kasir tidak terhenti. |
| Pesanan selesai diklik gagal dengan peringatan belum lunas | Pesanan masih berstatus `UNPAID` / `PARTIAL`. Catat pelunasan di detail pesanan terlebih dahulu, atau gunakan izin `OWNER` jika memang disetujui selesai sebelum lunas. |
| Pelanggan lupa tautan nota | Cari nama atau nomor HP di menu `/pesanan`, lalu klik salin tautan nota atau kirim ulang tombol **WhatsApp**. |

---

*Catatan Dokumentasi Visual (`CS042-109`): Panduan ini disiapkan untuk dipadukan dengan tangkapan layar teranotasi antarmuka aplikasi final dari tim Frontend.*
