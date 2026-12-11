import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ReceiptText,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { ApiErrorShape } from '../lib/axios';
import { UserRole } from '../types/pos';

interface LoginLocationState {
  from?: string;
  preferredRole?: UserRole;
}

const IS_DEV = import.meta.env.DEV;

const DEMO_EMAIL_BY_ROLE: Record<UserRole, string> = {
  STAFF: 'kasir.demo@example.com',
  OWNER: 'pemilik.demo@example.com',
};

export function LoginPage(): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const routeState = (location.state as LoginLocationState | null) ?? null;
  const { login, isAuthenticated, isAuthChecking, user, pushToast } = useApp();

  const initialRole: UserRole =
    routeState?.preferredRole === 'OWNER' ||
    searchParams.get('role')?.toUpperCase() === 'OWNER'
      ? 'OWNER'
      : 'STAFF';

  const [rolePreset, setRolePreset] = useState<UserRole>(initialRole);
  const [email, setEmail] = useState<string>(IS_DEV ? DEMO_EMAIL_BY_ROLE[initialRole] : '');
  const [password, setPassword] = useState<string>(IS_DEV ? 'Password123!' : '');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [rememberDevice, setRememberDevice] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthChecking && isAuthenticated) {
      const target = user.role === 'OWNER' ? '/rekap-kas' : '/kasir';
      navigate(target, { replace: true });
    }
  }, [isAuthChecking, isAuthenticated, user.role, navigate]);

  const handleRoleSwitch = (nextRole: UserRole): void => {
    setRolePreset(nextRole);
    setError(null);
    setEmail(DEMO_EMAIL_BY_ROLE[nextRole]);
  };

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('Alamat email dan kata sandi wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const authenticatedUser = await login(cleanEmail, password, rememberDevice);
      pushToast(
        'success',
        `Selamat datang, ${authenticatedUser.name}!`,
        authenticatedUser.role === 'OWNER'
          ? 'Sesi Pemilik aktif (akses penuh termasuk Rekap Kas & Laporan).'
          : 'Sesi Kasir aktif untuk operasional harian JB Laundry.'
      );

      const fallbackRoute = authenticatedUser.role === 'OWNER' ? '/rekap-kas' : '/kasir';
      const requestedFrom =
        routeState?.from && routeState.from !== '/login' ? routeState.from : null;
      const nextRoute =
        requestedFrom &&
        !(authenticatedUser.role !== 'OWNER' && requestedFrom.startsWith('/rekap-kas'))
          ? requestedFrom
          : fallbackRoute;
      navigate(nextRoute, { replace: true });
    } catch (err: unknown) {
      const apiErr = err as ApiErrorShape;
      const firstFieldError = Array.isArray(apiErr?.errors)
        ? apiErr.errors.find((item) => item.message)?.message
        : null;
      const message =
        firstFieldError ||
        apiErr?.message ||
        'Gagal masuk. Pastikan server backend aktif dan kredensial benar.';
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Panel Kiri Brand Biru */}
      <div className="bg-brand-600 text-white lg:w-[44%] xl:w-[45%] px-6 py-8 lg:px-14 lg:py-12 flex flex-col justify-between gap-10">
        {/* Brand Logo */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[10px] bg-white text-brand-600 flex items-center justify-center font-extrabold text-[15px] shrink-0">
            JB
          </div>
          <div>
            <p className="text-base font-bold leading-5">JB Laundry</p>
            <p className="text-xs text-blue-100 leading-[18px]">
              Java Brothers · Duren Sawit, Jakarta Timur
            </p>
          </div>
        </div>

        {/* Hero Copy */}
        <div className="max-w-md space-y-4">
          <h1 className="text-3xl lg:text-[38px] font-extrabold leading-[1.18] tracking-[-0.02em]">
            Catat cucian, terbitkan nota, dan rekap kas dalam satu tempat.
          </h1>
          <p className="text-sm lg:text-[15px] text-blue-100 leading-relaxed">
            Nota digital langsung terkirim ke WhatsApp pelanggan, dan uang masuk hari ini
            tercatat otomatis untuk pemilik.
          </p>
        </div>

        {/* Informasi Keamanan Sesi */}
        <div className="rounded-xl border border-white/25 bg-white/10 backdrop-blur-[2px] p-5 max-w-md space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-100">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Akses Terproteksi RBAC &amp; Sesi Aman</span>
          </div>
          <p className="text-xs text-blue-50/90 leading-relaxed">
            Setiap transaksi kasir dan perubahan status pesanan tercatat otomatis bersama sesi
            pengguna melalui cookie terenkripsi. Menu Rekap Kas &amp; Laporan PDF dibatasi khusus
            Pemilik (OWNER).
          </p>
        </div>
      </div>

      {/* Panel Kanan Form Login */}
      <div className="flex-1 flex flex-col items-center justify-center px-4 py-10 lg:px-12">
        <div className="w-full max-w-[440px] mb-3">
          <Link
            to="/portal"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-brand-600 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Portal Kasir &amp; Pemilik</span>
          </Link>
        </div>

        <div className="w-full max-w-[440px] bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-slate-900">Masuk ke akun Admin / Kasir</h2>
            <p className="text-sm text-slate-500 mt-1">
              Khusus Admin, Kasir &amp; Pemilik outlet. Pelanggan tidak perlu login.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Preset akun demo lokal (hanya tampil di mode development) */}
            {IS_DEV && (
              <div className="space-y-1.5">
                <span className="text-[13px] font-semibold text-slate-600 block">
                  Isi cepat akun demo
                </span>
                <div className="bg-slate-100 p-1 rounded-lg grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleRoleSwitch('STAFF')}
                    className={cn(
                      'h-9 rounded-[6px] flex items-center justify-center gap-2 text-sm transition-all',
                      rolePreset === 'STAFF'
                        ? 'bg-white text-slate-900 font-semibold shadow-sm'
                        : 'text-slate-600 font-medium hover:text-slate-900'
                    )}
                  >
                    <ReceiptText className="w-4 h-4" />
                    <span>Kasir (Staff)</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleRoleSwitch('OWNER')}
                    className={cn(
                      'h-9 rounded-[6px] flex items-center justify-center gap-2 text-sm transition-all',
                      rolePreset === 'OWNER'
                        ? 'bg-white text-slate-900 font-semibold shadow-sm'
                        : 'text-slate-600 font-medium hover:text-slate-900'
                    )}
                  >
                    <Store className="w-4 h-4" />
                    <span>Pemilik (Owner)</span>
                  </button>
                </div>
                <p className="text-xs text-slate-500 leading-[18px]">
                  Hak akses ditentukan otomatis oleh server sesuai akun email yang terdaftar.
                </p>
              </div>
            )}

            {/* Email */}
            <div>
              <label
                htmlFor="login-email"
                className="text-[13px] font-semibold text-slate-600 block mb-1.5"
              >
                Alamat email
              </label>
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                disabled={isSubmitting}
                value={email}
                onChange={(e) => {
                  setError(null);
                  setEmail(e.target.value);
                }}
                placeholder="nama@jblaundry.com"
                leadingIcon={<Mail className="w-[18px] h-[18px]" />}
              />
            </div>

            {/* Kata sandi */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="login-password"
                  className="text-[13px] font-semibold text-slate-600"
                >
                  Kata sandi
                </label>
                <button
                  type="button"
                  onClick={() =>
                    pushToast(
                      'info',
                      'Reset Kata Sandi',
                      'Hubungi pemilik outlet (Pak Mujahidin) untuk mengatur ulang kata sandi.'
                    )
                  }
                  className="text-xs font-semibold text-brand-600 hover:underline"
                >
                  Lupa sandi?
                </button>
              </div>

              <Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                disabled={isSubmitting}
                value={password}
                onChange={(e) => {
                  setError(null);
                  setPassword(e.target.value);
                }}
                placeholder="Masukkan kata sandi"
                leadingIcon={<Lock className="w-[18px] h-[18px]" />}
                trailingAddon={
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    className="text-slate-400 hover:text-slate-700 flex items-center"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                }
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 flex items-start gap-2 text-xs font-medium text-rose-700"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Tetap masuk */}
            <label
              htmlFor="remember-device"
              className="flex items-center gap-2.5 cursor-pointer select-none pt-1"
            >
              <input
                id="remember-device"
                type="checkbox"
                checked={rememberDevice}
                disabled={isSubmitting}
                onChange={(e) => setRememberDevice(e.target.checked)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={cn(
                  'w-5 h-5 rounded-[5px] flex items-center justify-center shrink-0 transition-colors',
                  rememberDevice
                    ? 'bg-brand-600 border-2 border-brand-600 text-white'
                    : 'bg-white border-2 border-slate-300'
                )}
              >
                {rememberDevice && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
              </span>
              <span className="text-sm text-slate-700">
                Tetap masuk di perangkat kasir ini (7 hari)
              </span>
            </label>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={isSubmitting}
              className="w-full"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memverifikasi...</span>
                </>
              ) : (
                <span>Masuk</span>
              )}
            </Button>
          </form>

          {IS_DEV && (
            <div className="mt-5 rounded-lg bg-slate-100 px-3.5 py-2.5 text-xs text-slate-600 leading-[18px] space-y-1">
              <p className="font-semibold text-slate-700">Akun demo seed lokal:</p>
              <p>Kasir: <code className="font-mono text-slate-800">kasir.demo@example.com</code></p>
              <p>Pemilik: <code className="font-mono text-slate-800">pemilik.demo@example.com</code></p>
            </div>
          )}
        </div>

        <p className="text-xs text-slate-500 mt-5 text-center">
          JB Laundry · Jl. Raya Duren Sawit, Jakarta Timur · Buka 07.00–21.00
        </p>
      </div>
    </div>
  );
}

export default LoginPage;
