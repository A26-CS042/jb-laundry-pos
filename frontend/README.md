# Frontend Web Application - JB Laundry POS

Aplikasi antarmuka pengguna (UI) kasir Point-of-Sale berbasis **React.js**, **Vite**, dan **Tailwind CSS** untuk mempermudah staf kasir mencatat transaksi pesanan, memproses pesan WhatsApp pelanggan, dan memantau rekapitulasi kas harian.

---

## 1. Sistem Desain & Komponen UI Modern

Komponen antarmuka pengguna dibangun secara modular di dalam direktori `src/components/ui/` dengan mengadopsi standar desain berbasis utility Tailwind CSS:

* `button.jsx`: Komponen tombol interaktif dengan varian visual (`primary`, `secondary`, `outline`, `danger`, `success`) dan ukuran adaptif (`sm`, `md`, `lg`).
* `card.jsx`: Kontainer kartu terstruktur yang memisahkan bagian `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, dan `CardFooter`.
* `badge.jsx`: Komponen indikator status transaksi dan gateway (`default`, `primary`, `success`, `warning`, `danger`).
* `input.jsx`: Formulir masukan teks dengan validasi visual terintegrasi (menampilkan pesan galat di bawah input saat terjadi kesalahan).

Seluruh ikon antarmuka menggunakan pustaka komponen SVG murni dari **`lucide-react`** (`Server`, `Database`, `CheckCircle2`, `AlertTriangle`, `Send`, `ShieldCheck`).

---

## 2. Konfigurasi Klien Jaringan (Axios Instance)

File `src/lib/axios.js` mengelola seluruh pemanggilan jaringan dari aplikasi browser ke backend.

### Prinsip Utama Gateway:
> [!IMPORTANT]
> Sesuai ketentuan rubrik Capstone, Frontend dilarang keras melakukan pemanggilan langsung ke endpoint microservice FastAPI (`:8000`). Seluruh request diarahkan ke `VITE_API_BASE_URL` yang mengarah ke Backend Express Gateway (`:5000/api/v1`).

### Fitur Interceptor:
* **Request Interceptor:** Otomatis menyematkan token Bearer JWT dari `localStorage` jika pengguna telah terautentikasi.
* **Response Interceptor:** Mengurai payload data respons dan menyeragamkan struktur objek galat jika terjadi kegagalan jaringan atau penolakan validasi server.

---

## 3. Menjalankan Aplikasi di Mode Pengembangan

```bash
# Instalasi pustaka dependensi
npm install

# Buat berkas environment
cp .env.example .env

# Jalankan server pengembangan lokal Vite
npm run dev
```

Aplikasi dapat dibuka melalui browser pada alamat: `http://localhost:5173`.
