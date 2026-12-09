import React, { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Eye, EyeOff, Lock, ReceiptText, Store, User } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { UserRole } from '../types/pos';

interface LoginLocationState {
  from?: string;
  preferredRole?: UserRole;
}

export function LoginPage(): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const routeState = (location.state as LoginLocationState | null) ?? null;
  const { login, orders, pushToast } = useApp();

  const initialRole: UserRole =
    routeState?.preferredRole === 'OWNER' ||
    searchParams.get('role')?.toUpperCase() === 'OWNER'
      ? 'OWNER'
      : 'STAFF';

  const [role, setRole] = useState<UserRole>(initialRole);
  const [username, setUsername] = useState<string>(
    initialRole === 'OWNER' ? 'hadi.pemilik' : 'dewi.kasir'
  );
  const [password, setPassword] = useState<string>('Password123!');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [rememberDevice, setRememberDevice] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const readyCount = orders.filter(
    (o) => o.status === 'READY_PICKUP' || o.status === 'READY_DELIVERY'
  ).length;

  const handleRoleSwitch = (nextRole: UserRole): void => {
    setRole(nextRole);
    setError(null);
    setUsername(nextRole === 'OWNER' ? 'hadi.pemilik' : 'dewi.kasir');
  };

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError('Username/email dan kata sandi wajib diisi.');
      return;
    }

    login(role, username, rememberDevice);
    pushToast(
      'success',
      `Selamat datang, ${role === 'OWNER' ? 'Pemilik' : 'Kasir'}!`,
      'Sesi operasional JB Laundry aktif.'
    );
    const fallbackRoute = role === 'OWNER' ? '/rekap-kas' : '/kasir';
    const requestedFrom =
      routeState?.from && routeState.from !== '/login' ? routeState.from : null;
    const nextRoute =
      requestedFrom && !(role !== 'OWNER' && requestedFrom.startsWith('/rekap-kas'))
        ? requestedFrom
        : fallbackRoute;
    navigate(nextRoute);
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

        {/* Ringkasan Outlet Hari Ini */}
        <div className="rounded-xl border border-white/25 bg-white/10 backdrop-blur-[2px] p-5 max-w-md">
          <p className="text-xs font-semibold text-blue-100 mb-3">Hari ini di outlet</p>
          <div className="grid grid-cols-2 gap-6">
            <div>
              <p className="text-2xl font-bold tabular-nums">{orders.length} nota</p>
              <p className="text-xs text-blue-100 mt-0.5">sudah diterbitkan</p>
            </div>
            <div>
              <p className="text-2xl font-bold tabular-nums">{readyCount} cucian</p>
              <p className="text-xs text-blue-100 mt-0.5">siap diambil/antar</p>
            </div>
          </div>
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
            {/* Masuk sebagai */}
            <div className="space-y-1.5">
              <span className="text-[13px] font-semibold text-slate-600 block">
                Masuk sebagai
              </span>
              <div className="bg-slate-100 p-1 rounded-lg grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => handleRoleSwitch('STAFF')}
                  className={cn(
                    'h-9 rounded-[6px] flex items-center justify-center gap-2 text-sm transition-all',
                    role === 'STAFF'
                      ? 'bg-white text-slate-900 font-semibold shadow-sm'
                      : 'text-slate-600 font-medium hover:text-slate-900'
                  )}
                >
                  <ReceiptText className="w-4 h-4" />
                  <span>Kasir</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRoleSwitch('OWNER')}
                  className={cn(
                    'h-9 rounded-[6px] flex items-center justify-center gap-2 text-sm transition-all',
                    role === 'OWNER'
                      ? 'bg-white text-slate-900 font-semibold shadow-sm'
                      : 'text-slate-600 font-medium hover:text-slate-900'
                  )}
                >
                  <Store className="w-4 h-4" />
                  <span>Pemilik</span>
                </button>
              </div>
              <p className="text-xs text-slate-500 leading-[18px]">
                Kasir: transaksi, antrean pick-up &amp; pesanan. Pemilik: semua menu termasuk Rekap Kas &amp; laporan.
              </p>
            </div>

            {/* Username atau email */}
            <div>
              <label
                htmlFor="login-username"
                className="text-[13px] font-semibold text-slate-600 block mb-1.5"
              >
                Username atau email
              </label>
              <Input
                id="login-username"
                value={username}
                onChange={(e) => {
                  setError(null);
                  setUsername(e.target.value);
                }}
                placeholder="dewi.kasir"
                leadingIcon={<User className="w-[18px] h-[18px]" />}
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
              <p className="text-xs font-medium text-rose-600" role="alert">
                {error}
              </p>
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
              <span className="text-sm text-slate-700">Tetap masuk di perangkat kasir ini</span>
            </label>

            <Button type="submit" variant="primary" size="lg" className="w-full">
              Masuk
            </Button>
          </form>

          <div className="mt-5 rounded-lg bg-slate-100 px-3.5 py-2.5 text-xs text-slate-500 leading-[18px]">
            Lupa sandi kasir? Minta pemilik mengatur ulang dari menu Pengaturan Staf.
          </div>
        </div>

        <p className="text-xs text-slate-500 mt-5 text-center">
          JB Laundry · Jl. Raya Duren Sawit, Jakarta Timur · Buka 07.00–21.00
        </p>
      </div>
    </div>
  );
}

export default LoginPage;
