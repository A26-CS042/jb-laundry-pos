# Frontend Web Application - JB Laundry POS

Aplikasi web antarmuka kasir Point-of-Sale (POS), portal pelanggan publik, dan dasbor pemilik berbasis **React 18**, **TypeScript 5.7**, **Vite 6**, dan **Tailwind CSS 3.4** untuk operasional **JB Laundry** (Live: https://jblaundry.com).

---

## 1. Arsitektur & Struktur Direktori

Seluruh kode frontend ditulis dengan TypeScript dan dipisahkan berdasarkan tanggung jawabnya di dalam direktori `src/`:

* `src/pages/`: Halaman utama aplikasi publik, kasir/staf, dan pemilik outlet (`CustomerHomePage.tsx`, `PublicPickupPage.tsx`, `PublicReceiptPage.tsx`, `LoginPage.tsx`, `CashierPosPage.tsx`, `AntreanPickUpPage.tsx`, `AiIntentChatPage.tsx`, `OrdersPage.tsx`, `PaymentLedgerPage.tsx`, `CashRecapPage.tsx`, `TariffSettingsPage.tsx`).
* `src/components/`:
  * `ui/`: Primitif antarmuka reusable (`badge.tsx`, `button.tsx`, `card.tsx`, `checkbox.tsx`, `drawer.tsx`, `input.tsx`, `reveal.tsx`, `row-menu.tsx`, `segmented.tsx`, `skeleton.tsx`, `status.tsx`, `stepper.tsx`).
  * `pos/`: Komponen alur kasir, antrean pick-up, nota, dan laporan (`AppShell.tsx`, `CustomerCard.tsx`, `ServiceSelectionCard.tsx`, `SatuanItemsCard.tsx`, `NotesCard.tsx`, `OrderSummaryPayment.tsx`, `OrderSuccessModal.tsx`, `PickupQrModal.tsx`, `PickupOpsHeader.tsx`, `CashReportPrintTemplate.tsx`, `MobileReportSheet.tsx`, `FeedbackToast.tsx`).
  * `chat/`: Widget Asisten JB Laundry (`AsistenChatWidget.tsx`, `ChatHeaderWidget.tsx`, `ChatMessageBubble.tsx`, `ChatComposerBar.tsx`, `ChatRichBlocks.tsx`).
  * `brand/`: Identitas visual outlet (`Wordmark.tsx`).
* `src/context/`: State global sesi autentikasi, antrean pick-up, kotak masuk chat 2-arah, daftar pesanan, dan notifikasi toast (`AppContext.tsx`).
* `src/services/`: Klien endpoint Backend Express API Gateway (`/api/v1`) beserta fallback lokal (`posApi.ts`).
* `src/lib/`: Konfigurasi instance Axios (`axios.ts`), utilitas kelas Tailwind (`utils.ts`), dan media query hook (`useMediaQuery.ts`).
* `src/utils/`: Kalkulasi tarif 3-dimensi & item satuan (`pricing.ts`), pemformatan Rupiah/berat/WA (`format.ts`), generator PDF nota thermal 80mm & laporan kas (`pdfReceipt.ts`, `pdfCashReport.ts`), parser pick-up & chatbot (`pickupAi.ts`, `chatbotEngine.ts`, `waStatusCheck.ts`, `waDraftLauncher.ts`), manajemen status & transaksi (`orderStatus.ts`, `transactions.ts`), dan penyimpanan cache lokal (`orderCashierStore.ts`, `orderItemsStore.ts`).
* `src/config/`: Identitas dan jam operasional outlet (`outlet.ts`).
* `src/types/`: Definisi tipe TypeScript lintas modul (`pos.ts`).

Referensi desain, kontrak API, dan panduan operasional:
* Pedoman token & gaya desain: [`style.md`](./style.md)
* Mockup: [`docs/Mockup - JB Laundry.png`](../docs/Mockup_JB_Laundry.png)
* Kontrak API lengkap: [`docs/api-contract.md`](../docs/api-contract.md)
* Panduan Pengguna Ringkas: [`docs/USER_MANUAL_JB_LAUNDRY.md`](../docs/USER_MANUAL_JB_LAUNDRY.md)
* Hasil Pengujian Black Box: [`docs/Pengujian_Blackbox_Frontend_JB_Laundry_A26_CS042.pdf`](../docs/Pengujian_Blackbox_Frontend_JB_Laundry_A26_CS042.pdf)

---

## 2. Daftar Rute & Kontrol Akses (RBAC)

Pengaturan rute dan penjaga akses (`RequireAdmin` & `RequireOwner`) dikelola di `src/App.tsx`:

| Rute | Akses | Halaman | Fungsi Utama |
| :--- | :--- | :--- | :--- |
| `/` | Publik | `CustomerHomePage` | Beranda pelanggan, tabel tarif kiloan, dan pelacakan status via kode lacak 8 karakter (`JBLXXXXX`) atau tautan nota |
| `/pickup` | Publik | `PublicPickupPage` | Form pick-up tanpa login (titik jemput, wadah, checklist isi pakaian & item satuan beserta ukuran/sprei/sarung bantal) |
| `/nota` & `/nota/:orderId` | Publik | `PublicReceiptPage` | Nota digital publik dengan progres status, rincian item, unduh PDF 80mm, dan bagikan WhatsApp |
| `/login` | Publik | `LoginPage` | Halaman masuk untuk peran Kasir (`STAFF`) maupun Pemilik (`OWNER`) |
| `/kasir` | `STAFF`, `OWNER` | `CashierPosPage` | Transaksi baru kasir (kiloan 3-dimensi, item satuan & dry clean v2, pembayaran Lunas/DP/Bayar nanti) |
| `/antrean-pickup` | `STAFF`, `OWNER` | `AntreanPickUpPage` | Antrean pick-up, QR form publik, status jemput, dan Drawer Timbang untuk menerbitkan nota |
| `/ai-intent` | `STAFF`, `OWNER` | `AiIntentChatPage` | Inbox chat pelanggan 2-arah, parser WhatsApp ke form kasir, dan kontrol jeda/aktif Asisten AI |
| `/pesanan` | `STAFF`, `OWNER` | `OrdersPage` | Daftar pesanan, filter, pembaruan lifecycle status, pencatatan cicilan/pelunasan, dan pengingat WA |
| `/riwayat-pembayaran` | `STAFF`, `OWNER` | `PaymentLedgerPage` | Ledger riwayat transaksi masuk per metode pembayaran (`CASH`, `QRIS`, `BCA_TRANSFER`) |
| `/rekap-kas` | `OWNER` | `CashRecapPage` | Dasbor omzet, proyeksi beban 7 hari, deteksi risiko *churn* pelanggan, dan ekspor laporan kas PDF |
| `/pengaturan-tarif` | `OWNER` | `TariffSettingsPage` | Pengaturan tarif layanan 3-dimensi (`services`) dan aturan pembulatan harga (`settings`) |

---

## 3. Fitur Utama Antarmuka

* **Kasir POS & Input Satuan/Dry Clean v2:** Mendukung layanan kiloan (`Cuci + Setrika Lengkap`, `Cuci Saja`, `Setrika Saja`) dengan paket waktu (`Reguler`, `Express`, `Kilat`), treatment noda, serta input harga manual per item untuk Item Satuan & Dry Clean lengkap dengan pilihan ukuran `K/B/J` (`Bed Cover`, `Selimut`) dan jenis sprei + jumlah sarung bantal fleksibel (`Sprei`).
* **Form Pick-Up & Drawer Timbang:** Pelanggan dapat mengisi checklist pakaian, sprei, bed cover, selimut, dan item lainnya tanpa login, lalu kasir menimbang berat aktual serta mengonfirmasi harga item satuan sebelum menerbitkan nota digital.
* **Nota Digital, Pelacakan Publik & PDF 80mm:** Menampilkan progres pesanan, kode lacak `JBLXXXXX`, rincian layanan/item satuan, dan ekspor PDF ukuran thermal 80mm melalui `jsPDF` (tanpa baris tunai diterima/kembalian pada nota pelanggan).
* **Asisten Chat & Inbox 2-Arah:** Widget chatbot pelanggan di seluruh halaman publik yang tersinkron dengan kotak masuk staf di `/ai-intent` dengan fitur takeover manual oleh kasir/owner.
* **Analitik & Rekap Kas Pemilik:** Grafik tren omzet, distribusi layanan, proyeksi beban 7 hari, daftar pelanggan berisiko *churn*, serta cetak/ekspor laporan kas.

---

## 4. Konfigurasi Klien Jaringan & Autentikasi (`src/lib/axios.ts`)

Seluruh komunikasi API dikelola melalui instance Axios di `src/lib/axios.ts`:

> [!IMPORTANT]
> Sesuai ketentuan arsitektur Capstone, Frontend **dilarang keras** memanggil microservice FastAPI (`ai-service`) secara langsung. Seluruh request diarahkan ke `VITE_API_BASE_URL` milik Backend Express API Gateway (`/api/v1`).

* **Autentikasi Cookie `HttpOnly`:** Instance Axios mengirim `withCredentials: true` sehingga sesi JWT (`jbl_session`) dikelola lewat cookie `HttpOnly` tanpa menyimpan token di `localStorage`.
* **Response Interceptor & Error Handling:** Menyeragamkan format galat menjadi `ApiErrorShape` (`message`, `status`, `errors`, `statusCode`). Ketika menerima status `401` di luar rute `/auth/*`, interceptor memicu event `jb:auth:unauthorized` agar `AppContext` membersihkan sesi dan mengarahkan pengguna ke `/login`.
* **Fallback & Penyimpanan Lokal Aman:** Ketika backend belum mengembalikan rincian item atau AI service sedang offline, helper lokal di `posApi.ts`, `chatbotEngine.ts`, `orderCashierStore.ts`, dan `orderItemsStore.ts` menjaga alur operasional tetap berjalan.

---

## 5. Menjalankan Aplikasi di Mode Pengembangan

```bash
# 1. Masuk ke direktori frontend dan pasang dependensi
cd frontend
npm install

# 2. Salin berkas environment dan sesuaikan URL backend
cp .env.example .env

# 3. Jalankan server pengembangan Vite
npm run dev
```

Aplikasi berjalan di `http://localhost:5173`.

### Variabel Lingkungan (`.env.example`)

| Variabel | Wajib | Keterangan |
| :--- | :---: | :--- |
| `VITE_API_BASE_URL` | Ya | URL base Backend Express API Gateway (default: `http://localhost:5000/api/v1`) |
| `VITE_PUBLIC_APP_URL` | Tidak | URL publik frontend untuk QR & tautan form pick-up (otomatis mengikuti origin deploy jika kosong) |
| `VITE_OUTLET_NAME`, `VITE_OUTLET_ADDRESS`, `VITE_OUTLET_HOURS`, `VITE_OUTLET_WA_PHONE`, `VITE_OUTLET_WA_DISPLAY`, `VITE_OUTLET_OWNER_NAME` | Tidak | Kustomisasi identitas & kontak outlet (memiliki nilai default di `src/config/outlet.ts`) |

### Skrip `package.json`

```bash
# Menjalankan dev server Vite
npm run dev

# Memeriksa tipe TypeScript tanpa menghasilkan output build
npm run typecheck

# Typecheck + build produksi ke direktori dist/
npm run build

# Pratinjau hasil build produksi secara lokal
npm run preview
```

---

## 6. Deployment ke Vercel (Auto-Deploy via GitHub Actions)

Konfigurasi `vercel.json` sudah menyertakan rewrite SPA (`/(.*) -> /index.html`) serta perintah build `tsc --noEmit && vite build`. Deployment otomatis ke Vercel dijalankan oleh `.github/workflows/deploy-frontend.yml` setiap ada push ke branch `main` yang menyentuh `frontend/**` (atau melalui `workflow_dispatch`).

### A. Environment Variables di Vercel
Pada project frontend di Vercel (**Settings -> Environment Variables**), pastikan variabel berikut terisi untuk environment `Production`:
* `VITE_API_BASE_URL`: URL produksi Backend Express API Gateway (misalnya `https://backend.jblaundry.com/api/v1`).
* Variabel opsional `VITE_PUBLIC_APP_URL` dan `VITE_OUTLET_*` bila berbeda dari default.

### B. Sinkronisasi dengan Backend
Karena autentikasi memakai cookie `HttpOnly`, pastikan environment backend di Vercel telah mencantumkan domain frontend di `CLIENT_ORIGIN` dan `PUBLIC_WEB_URL`, serta mengatur `AUTH_COOKIE_SAMESITE` (`none` bila lintas situs atau `lax` bila berbagi domain induk).

### C. GitHub Repository Secrets
Workflow `.github/workflows/deploy-frontend.yml` memerlukan secrets berikut di repositori GitHub (**Settings -> Secrets and variables -> Actions**):
* `VERCEL_TOKEN`: Personal Access Token akun Vercel.
* `VERCEL_ORG_ID`: ID organisasi/akun Vercel.
* `VERCEL_FRONTEND_PROJECT_ID`: ID project frontend di Vercel.
