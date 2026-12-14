import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Check, Eye, EyeOff, Loader2, Lock, Mail, ReceiptText, Store } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Segmented } from '../components/ui/segmented';
import { RevealGroup, RevealItem } from '../components/ui/reveal';
import { Wordmark } from '../components/brand/Wordmark';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { ApiErrorShape } from '../lib/axios';
import { UserRole } from '../types/pos';
import { OUTLET_ADDRESS, OUTLET_HOURS } from '../config/outlet';
import heroSrc from '../assets/brand/hero-laundry-room.jpg';

interface LoginLocationState {
  from?: string;
  preferredRole?: UserRole;
}

const IS_DEV = import.meta.env.DEV;

const DEMO_EMAIL_BY_ROLE: Record<UserRole, string> = {
  STAFF: 'kasir.demo@example.com',
  OWNER: 'pemilik.demo@example.com',
};

const ROLE_OPTIONS = [
  { value: 'STAFF', label: 'Kasir', icon: <ReceiptText aria-hidden="true" /> },
  { value: 'OWNER', label: 'Pemilik', icon: <Store aria-hidden="true" /> },
] as const;

export function LoginPage(): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const routeState = (location.state as LoginLocationState | null) ?? null;
  const { login, isAuthenticated, isAuthChecking, user, pushToast } = useApp();

  const initialRole: UserRole =
    routeState?.preferredRole === 'OWNER' || searchParams.get('role')?.toUpperCase() === 'OWNER' ? 'OWNER' : 'STAFF';

  const [rolePreset, setRolePreset] = useState<UserRole>(initialRole);
  const [email, setEmail] = useState<string>(IS_DEV ? DEMO_EMAIL_BY_ROLE[initialRole] : '');
  const [password, setPassword] = useState<string>(IS_DEV ? 'Password123!' : '');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [rememberDevice, setRememberDevice] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthChecking && isAuthenticated) {
      navigate(user.role === 'OWNER' ? '/rekap-kas' : '/kasir', { replace: true });
    }
  }, [isAuthChecking, isAuthenticated, user.role, navigate]);

  const handleRoleSwitch = (nextRole: UserRole): void => {
    setRolePreset(nextRole);
    setError(null);
    setEmail(DEMO_EMAIL_BY_ROLE[nextRole]);
  };

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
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
        `Selamat datang, ${authenticatedUser.name}`,
        authenticatedUser.role === 'OWNER'
          ? 'Sesi pemilik aktif, termasuk Rekap Kas dan laporan.'
          : 'Sesi kasir aktif untuk operasional hari ini.'
      );

      const fallbackRoute = authenticatedUser.role === 'OWNER' ? '/rekap-kas' : '/kasir';
      const requestedFrom = routeState?.from && routeState.from !== '/login' ? routeState.from : null;
      // Kasir yang semula diarahkan dari /rekap-kas tidak boleh kembali ke sana setelah login.
      const nextRoute =
        requestedFrom && !(authenticatedUser.role !== 'OWNER' && requestedFrom.startsWith('/rekap-kas'))
          ? requestedFrom
          : fallbackRoute;
      navigate(nextRoute, { replace: true });
    } catch (err: unknown) {
      const apiErr = err as ApiErrorShape;
      const firstFieldError = Array.isArray(apiErr?.errors)
        ? apiErr.errors.find((item) => item.message)?.message
        : null;
      setError(firstFieldError || apiErr?.message || 'Gagal masuk. Pastikan server aktif dan kredensial benar.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative isolate min-h-dvh bg-canvas">
      <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-[340px] overflow-hidden">
        <img
          src={heroSrc}
          alt=""
          width={1170}
          height={780}
          decoding="async"
          className="h-full w-full scale-[1.04] object-cover object-[50%_42%] blur-[4.15px]"
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(240,244,249,0.7)_0%,rgba(240,244,249,0.55)_45%,#F0F4F9_100%)]" />
      </div>

      <header className="mx-auto flex max-w-page items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-0 lg:py-[23px]">
        <Link to="/" className="rounded-inset" aria-label="JB Laundry, beranda">
          <Wordmark className="h-[30px] sm:h-[35px]" />
        </Link>
        <Link
          to="/portal"
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/90 px-3.5 text-[13px] font-semibold text-ink-2 shadow-float transition-colors duration-150 ease-out hover:text-ink [&_svg]:size-4"
        >
          <ArrowLeft aria-hidden="true" />
          Portal
        </Link>
      </header>

      <main className="mx-auto w-full max-w-[440px] px-4 pb-16 pt-6 sm:pt-14">
        <RevealGroup>
          <RevealItem>
            <div className="rounded-surface border border-transparent bg-white p-6 shadow-raised sm:p-8">
              <h1 className="text-page font-bold text-ink">Masuk ke akun</h1>
              <p className="mt-1.5 text-ui text-ink-3">Khusus kasir dan pemilik outlet. Pelanggan tidak perlu login.</p>

              <form onSubmit={handleSubmit} className="mt-7 flex flex-col gap-5" noValidate>
                {IS_DEV && (
                  <div className="flex flex-col gap-2">
                    <span className="text-caption font-semibold text-ink-3">Isi cepat akun demo (mode development)</span>
                    <Segmented
                      value={rolePreset}
                      onChange={handleRoleSwitch}
                      options={ROLE_OPTIONS}
                      ariaLabel="Pilih akun demo"
                      layoutId="login-role-indicator"
                      className="w-full"
                    />
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="login-email" className="text-[13px] font-semibold text-ink-2">
                    Alamat email
                  </label>
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    disabled={isSubmitting}
                    value={email}
                    onChange={(event) => {
                      setError(null);
                      setEmail(event.target.value);
                    }}
                    placeholder="email@example.com"
                    leadingIcon={<Mail />}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="login-password" className="text-[13px] font-semibold text-ink-2">
                      Kata sandi
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        pushToast('info', 'Lupa kata sandi', 'Minta pemilik outlet mengatur ulang dari pengaturan staf.')
                      }
                      className="rounded-full text-caption font-semibold text-brand-700 underline-offset-4 hover:underline"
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
                    onChange={(event) => {
                      setError(null);
                      setPassword(event.target.value);
                    }}
                    placeholder="Kata sandi Anda"
                    leadingIcon={<Lock />}
                    trailingAddon={
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                        aria-pressed={showPassword}
                        className="-mr-1.5 flex size-9 items-center justify-center rounded-full text-ink-3 transition-colors duration-150 ease-out hover:bg-canvas hover:text-ink [&_svg]:size-[18px]"
                      >
                        {showPassword ? <EyeOff /> : <Eye />}
                      </button>
                    }
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-inset bg-danger-soft px-3.5 py-3 text-ui font-semibold text-danger"
                  >
                    <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <label htmlFor="remember-device" className="flex cursor-pointer items-center gap-3">
                  <input
                    id="remember-device"
                    type="checkbox"
                    checked={rememberDevice}
                    disabled={isSubmitting}
                    onChange={(event) => setRememberDevice(event.target.checked)}
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-[6px] border-2 transition-colors duration-150 ease-out',
                      'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-600',
                      rememberDevice ? 'border-brand-600 bg-brand-600 text-white' : 'border-field bg-white'
                    )}
                  >
                    {rememberDevice && <Check className="size-3.5" />}
                  </span>
                  <span className="text-ui text-ink-2">Tetap masuk di perangkat ini (7 hari)</span>
                </label>

                <Button type="submit" size="lg" disabled={isSubmitting} className="mt-1 w-full">
                  {isSubmitting ? (
                    <>
                      <Loader2 aria-hidden="true" className="animate-spin" />
                      Memverifikasi…
                    </>
                  ) : (
                    'Masuk'
                  )}
                </Button>
              </form>
            </div>
          </RevealItem>

          {IS_DEV && (
            <RevealItem>
              <p className="mt-4 px-2 text-caption leading-relaxed text-ink-3">
                Akun demo dari seed lokal: <span className="font-semibold text-ink-2">kasir.demo@example.com</span> dan{' '}
                <span className="font-semibold text-ink-2">pemilik.demo@example.com</span>.
              </p>
            </RevealItem>
          )}
        </RevealGroup>

        <p className="mt-10 text-center text-caption text-ink-3">
          {OUTLET_ADDRESS} · {OUTLET_HOURS}
        </p>
      </main>
    </div>
  );
}

export default LoginPage;
