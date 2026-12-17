import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  ReceiptText,
  RefreshCw,
  Search,
  Store,
  Truck,
  WalletCards,
  X,
  XCircle,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { SpeedPackage, TariffCatalog } from '../types/pos';
import {
  formatCompletionEstimate,
  formatIndonesianDateInfo,
  formatRupiah,
  formatWeightId,
  getPaymentMethodLabel,
  toWhatsAppLink,
} from '../utils/format';
import { deserializeReceiptSatuanItems } from '../utils/pricing';
import {
  BackendPublicOrderTrack,
  fetchTariffCatalog,
  trackPublicOrderStatus,
} from '../services/posApi';
import {
  OUTLET_ADDRESS,
  OUTLET_HOURS,
  OUTLET_NAME,
  OUTLET_WA_DISPLAY,
  OUTLET_WA_PHONE,
} from '../config/outlet';
import { Wordmark } from '../components/brand/Wordmark';
import { RevealGroup, RevealItem } from '../components/ui/reveal';
import { Skeleton, SkeletonRegion } from '../components/ui/skeleton';
import { PaymentLabel, StatusDot } from '../components/ui/status';
import { StatusTone } from '../utils/orderStatus';
import heroSrc from '../assets/brand/hero-laundry-room.jpg';
import mascotSrc from '../assets/brand/mascot-chip.png';

const SECTION_LINKS = [
  { href: '#layanan', label: 'Layanan' },
  { href: '#keunggulan', label: 'Keunggulan' },
  { href: '#harga', label: 'Harga' },
  { href: '#bantuan', label: 'Bantuan' },
] as const;

const PACKAGES: readonly SpeedPackage[] = ['REGULER', 'EXPRESS', 'KILAT'];

// React 18 belum mengenal prop fetchPriority; atribut huruf kecil diteruskan apa adanya ke DOM.
const HERO_IMAGE_PRIORITY: Record<string, string> = { fetchpriority: 'high' };

const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

// Mockup 3 (452:123): bayangan teks Figma + halo rapat 1px agar tepi huruf tetap terbaca di atas foto.
const HERO_TEXT_SHADOW = '[text-shadow:0_1px_2px_rgba(6,21,42,0.45),0_4px_22px_rgba(0,0,0,0.25)]';

const FEATURES = [
  {
    icon: ReceiptText,
    title: 'Nota digital di WhatsApp',
    body: 'Tiap pesanan punya tautan nota sendiri. Tidak perlu menyimpan kertas.',
  },
  {
    icon: Clock,
    title: 'Estimasi selesai tertulis',
    body: 'Perkiraan jam selesai tercatat di nota sesuai paket yang dipilih.',
  },
  {
    icon: WalletCards,
    title: 'Tunai, QRIS, atau transfer BCA',
    body: 'Bayar saat titip atau saat mengambil, dicatat langsung oleh kasir.',
  },
  {
    icon: Truck,
    title: 'Antar-jemput dari pos atau rumah',
    body: 'Isi form pick-up tanpa daftar akun. Kasir mengonfirmasi lewat WhatsApp.',
  },
] as const;

const HOW_IT_WORKS = [
  { step: '1', title: 'Isi form pick-up', body: 'Nama, nomor WhatsApp, titik jemput, dan jumlah potong pakaian.' },
  { step: '2', title: 'Dijemput lalu ditimbang', body: 'Kurir mengambil cucian, kasir menimbang berat aktual di outlet.' },
  { step: '3', title: 'Terima nota digital', body: 'Status cuci dan tagihan bisa dipantau dari tautan nota.' },
] as const;

function getTrackedStatusMeta(track: BackendPublicOrderTrack): {
  label: string;
  tone: StatusTone;
  stepIndex: number;
} {
  const upper = (track.order_status || '').toUpperCase();
  if (upper === 'CANCELLED') return { label: 'Dibatalkan', tone: 'danger', stepIndex: -1 };
  if (upper === 'PROCESSING') return { label: 'Sedang Dicuci', tone: 'progress', stepIndex: 1 };
  if (upper === 'READY') {
    return {
      label: track.order_source === 'WHATSAPP' ? 'Siap Diantar' : 'Siap Diambil',
      tone: 'ready',
      stepIndex: 2,
    };
  }
  if (upper === 'COMPLETED') return { label: 'Selesai', tone: 'done', stepIndex: 4 };
  return { label: 'Diterima', tone: 'neutral', stepIndex: 0 };
}

function extractTrackReference(rawInput: string): string {
  const trimmed = rawInput.trim();
  const uuidMatch = trimmed.match(UUID_PATTERN);
  if (uuidMatch) {
    return uuidMatch[0];
  }
  return trimmed.replace(/^#/, '').replace(/\s+/g, '').toUpperCase();
}

interface TrackerPillProps {
  query: string;
  onQueryChange: (next: string) => void;
  isTracking: boolean;
  error: string | null;
  onSubmit: (event: React.FormEvent) => void;
}

function TrackerPill({
  query,
  onQueryChange,
  isTracking,
  error,
  onSubmit,
}: TrackerPillProps): JSX.Element {
  const { openChatWidget } = useApp();
  const hasQuery = query.trim().length > 0;

  return (
    <form role="search" aria-label="Lacak status cucian" onSubmit={onSubmit} className="w-full max-w-[407px]">
      <div
        className={cn(
          'flex h-[46px] items-center gap-3 rounded-full border border-black/5 bg-white pl-4 pr-[6px] shadow-float',
          'transition-shadow duration-150 ease-out focus-within:shadow-[0_0_0_3px_rgba(35,100,180,0.28),0_2px_27px_rgba(0,0,0,0.05)]'
        )}
      >
        <Search aria-hidden="true" className="size-5 shrink-0 text-ink-3" />
        <label htmlFor="tracker-query" className="sr-only">
          Kode lacak 8 karakter atau tautan nota
        </label>
        <input
          id="tracker-query"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Kode lacak (cth. JBL7K9M2) atau tautan…"
          aria-describedby={error ? 'tracker-error' : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-base font-medium text-ink placeholder:text-ink-3 focus-visible:outline-none sm:text-ui [&::-webkit-search-cancel-button]:hidden"
        />
        <AnimatePresence mode="popLayout" initial={false}>
          {hasQuery ? (
            <motion.button
              key="track"
              type="submit"
              disabled={isTracking}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.15, ease: 'easeOut' } }}
              exit={{ opacity: 0, y: -4, transition: { duration: 0.15, ease: 'easeOut' } }}
              className="flex h-[34px] shrink-0 items-center gap-1.5 rounded-full bg-brand-600 pl-3.5 pr-3 text-caption font-bold text-white transition-[transform,background-color] duration-150 ease-out hover:bg-brand-700 active:scale-[0.98] disabled:opacity-60"
            >
              {isTracking ? (
                <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
              ) : (
                <ArrowRight aria-hidden="true" className="size-3.5" />
              )}
              {isTracking ? 'Mencari…' : 'Lacak'}
            </motion.button>
          ) : (
            <motion.button
              key="ask"
              type="button"
              onClick={openChatWidget}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.15, ease: 'easeOut' } }}
              exit={{ opacity: 0, y: -4, transition: { duration: 0.15, ease: 'easeOut' } }}
              className="flex h-[34px] shrink-0 items-center gap-1.5 rounded-full border border-black/5 bg-white pl-3 pr-3.5 text-caption font-semibold text-ink transition-[transform,background-color] duration-150 ease-out hover:bg-canvas active:scale-[0.98]"
            >
              <img src={mascotSrc} alt="" width={16} height={16} className="size-4" />
              Tanya CS
            </motion.button>
          )}
        </AnimatePresence>
      </div>
      {error && (
        <p
          id="tracker-error"
          role="alert"
          className="mx-auto mt-3 w-fit rounded-full bg-white px-3.5 py-1.5 text-caption font-semibold text-danger shadow-float"
        >
          {error}
        </p>
      )}
    </form>
  );
}

function TariffTable({ catalog }: { catalog: TariffCatalog | null }): JSX.Element {
  if (!catalog) {
    return (
      <SkeletonRegion label="Memuat daftar tarif" className="flex flex-col gap-3 p-5 sm:p-6">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex items-center justify-between gap-6">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </SkeletonRegion>
    );
  }

  const visiblePackages = PACKAGES.filter(
    (pkg) =>
      catalog.complete[pkg].isActive ||
      catalog.washOnly[pkg].isActive ||
      catalog.ironOnly[pkg].isActive
  );

  const getPackageMeta = (pkg: SpeedPackage) => {
    const firstActive = [catalog.complete[pkg], catalog.washOnly[pkg], catalog.ironOnly[pkg]].find(
      (entry) => entry.isActive
    );
    return {
      label: firstActive?.label ?? catalog.complete[pkg].label,
      durationLabel: firstActive?.durationLabel ?? catalog.complete[pkg].durationLabel,
    };
  };

  return (
    <>
      <ul className="divide-y divide-ink/[0.08] sm:hidden">
        {visiblePackages.map((pkg) => {
          const meta = getPackageMeta(pkg);
          const entries = [
            { label: 'Cuci + setrika', tariff: catalog.complete[pkg] },
            { label: 'Cuci saja', tariff: catalog.washOnly[pkg] },
            { label: 'Setrika saja', tariff: catalog.ironOnly[pkg] },
          ] as const;
          return (
            <li key={pkg} className="px-5 py-4">
              <p className="text-body font-bold text-ink">
                {meta.label}
                <span className="ml-2 font-medium text-ink-3">{meta.durationLabel}</span>
              </p>
              <dl className="mt-2 grid grid-cols-3 gap-2 text-caption tabular-nums">
                {entries.map(({ label, tariff }) => (
                  <div key={label}>
                    <dt className="text-ink-3">{label}</dt>
                    <dd
                      className={cn(
                        'mt-0.5 text-ui font-bold',
                        tariff.isActive ? 'text-ink' : 'text-ink-3'
                      )}
                    >
                      {tariff.isActive ? formatRupiah(tariff.pricePerKg) : '—'}
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          );
        })}
        {catalog.treatmentActive && (
          <li className="flex items-center justify-between gap-4 px-5 py-4">
            <span className="text-body font-semibold text-ink">Treatment noda</span>
            <span className="text-ui font-bold tabular-nums text-ink">
              +{formatRupiah(catalog.treatmentFee)}
              <span className="font-medium text-ink-3">/nota</span>
            </span>
          </li>
        )}
      </ul>
      <table className="hidden w-full border-collapse text-left sm:table">
        <caption className="sr-only">Tarif kiloan per paket waktu</caption>
        <thead>
          <tr className="text-caption font-semibold text-ink-3">
            <th scope="col" className="px-5 pb-3 pt-5 font-semibold sm:px-6">
              Paket
            </th>
            <th scope="col" className="px-3 pb-3 pt-5 text-right font-semibold">
              Cuci + setrika
            </th>
            <th scope="col" className="px-3 pb-3 pt-5 text-right font-semibold">
              Cuci saja
            </th>
            <th scope="col" className="px-5 pb-3 pt-5 text-right font-semibold sm:px-6">
              Setrika saja
            </th>
          </tr>
        </thead>
        <tbody className="text-body tabular-nums">
          {visiblePackages.map((pkg) => {
            const meta = getPackageMeta(pkg);
            return (
              <tr key={pkg} className="border-t border-ink/[0.08]">
                <th scope="row" className="px-5 py-3.5 font-semibold text-ink sm:px-6">
                  {meta.label}
                  <span className="ml-2 font-medium text-ink-3">{meta.durationLabel}</span>
                </th>
                <td className="px-3 py-3.5 text-right font-bold text-ink">
                  {catalog.complete[pkg].isActive ? (
                    <>
                      {formatRupiah(catalog.complete[pkg].pricePerKg)}
                      <span className="font-medium text-ink-3">/kg</span>
                    </>
                  ) : (
                    <span className="font-medium text-ink-3">—</span>
                  )}
                </td>
                <td className="px-3 py-3.5 text-right font-semibold text-ink-2">
                  {catalog.washOnly[pkg].isActive ? (
                    <>
                      {formatRupiah(catalog.washOnly[pkg].pricePerKg)}
                      <span className="font-medium text-ink-3">/kg</span>
                    </>
                  ) : (
                    <span className="font-medium text-ink-3">—</span>
                  )}
                </td>
                <td className="px-5 py-3.5 text-right font-semibold text-ink-2 sm:px-6">
                  {catalog.ironOnly[pkg].isActive ? (
                    <>
                      {formatRupiah(catalog.ironOnly[pkg].pricePerKg)}
                      <span className="font-medium text-ink-3">/kg</span>
                    </>
                  ) : (
                    <span className="font-medium text-ink-3">—</span>
                  )}
                </td>
              </tr>
            );
          })}
          {catalog.treatmentActive && (
            <tr className="border-t border-ink/[0.08]">
              <th scope="row" className="px-5 py-3.5 font-semibold text-ink sm:px-6">
                Treatment noda / bahan khusus
              </th>
              <td colSpan={3} className="px-5 py-3.5 text-right font-bold text-ink sm:px-6">
                +{formatRupiah(catalog.treatmentFee)}
                <span className="font-medium text-ink-3">/nota</span>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

export function CustomerHomePage(): JSX.Element {
  const { openChatWidget } = useApp();
  const [catalog, setCatalog] = useState<TariffCatalog | null>(null);
  const [receiptQuery, setReceiptQuery] = useState<string>('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [trackedOrder, setTrackedOrder] = useState<BackendPublicOrderTrack | null>(null);
  const [isTracking, setIsTracking] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    fetchTariffCatalog().then((result) => {
      if (active) setCatalog(result);
    });
    return () => {
      active = false;
    };
  }, []);

  const fetchLiveTrack = async (rawReference: string): Promise<void> => {
    const cleaned = extractTrackReference(rawReference);
    if (!cleaned) {
      setTrackedOrder(null);
      setLookupError('Masukkan kode lacak 8 karakter (contoh: JBL7K9M2) terlebih dahulu.');
      return;
    }

    setIsTracking(true);
    setLookupError(null);
    try {
      const result = await trackPublicOrderStatus(cleaned);
      setTrackedOrder(result);
    } catch (err: unknown) {
      const message =
        typeof err === 'object' &&
        err !== null &&
        'message' in err &&
        typeof (err as { message?: unknown }).message === 'string'
          ? (err as { message: string }).message
          : 'Pesanan dengan kode lacak tersebut tidak ditemukan. Periksa kembali kode lacak 8 karakter pada nota Anda.';
      setTrackedOrder(null);
      setLookupError(message);
    } finally {
      setIsTracking(false);
    }
  };

  const handleTrackOrder = (event: React.FormEvent): void => {
    event.preventDefault();
    void fetchLiveTrack(receiptQuery);
  };

  const trackedStatusMeta = trackedOrder ? getTrackedStatusMeta(trackedOrder) : null;
  const isTrackedOrderPaid = trackedOrder
    ? (trackedOrder.payment?.status ?? trackedOrder.payment_status) === 'PAID'
    : false;
  const trackedCreatedInfo = trackedOrder
    ? formatIndonesianDateInfo(new Date(trackedOrder.created_at))
    : null;
  const trackedEstimateInfo = trackedOrder?.estimated_completion_at
    ? formatCompletionEstimate(new Date(trackedOrder.estimated_completion_at), 0)
    : null;
  const trackedEstimateDisplay = trackedEstimateInfo
    ? `${trackedEstimateInfo.dateLabel} · ${trackedEstimateInfo.timeLabel.replace('pukul ', '')}`
    : '-';
  const trackedServiceTitle = trackedOrder
    ? trackedOrder.service.laundry_type === 'KHUSUS'
      ? 'Setrika Saja'
      : trackedOrder.service.laundry_type_name
    : '';
  const trackedPaymentLabel = trackedOrder
    ? trackedOrder.payment.methods.length > 0
      ? trackedOrder.payment.methods.map((m) => getPaymentMethodLabel(m)).join(' + ')
      : isTrackedOrderPaid
      ? 'Lunas'
      : 'Bayar saat pengambilan'
    : '';
  const trackedSatuanItems = trackedOrder
    ? deserializeReceiptSatuanItems(trackedOrder.pricing.satuan_items)
    : [];
  const trackedDryCleanItems = trackedOrder
    ? deserializeReceiptSatuanItems(trackedOrder.pricing.dry_clean_items)
    : [];
  const trackedItemizedTotal =
    trackedSatuanItems.reduce((sum, entry) => sum + entry.subtotal, 0) +
    trackedDryCleanItems.reduce((sum, entry) => sum + entry.subtotal, 0);
  const trackedUnitemizedSatuan = trackedOrder
    ? Math.max(0, trackedOrder.pricing.satuan_price - trackedItemizedTotal)
    : 0;

  const waLink = toWhatsAppLink(OUTLET_WA_PHONE, 'Halo JB Laundry, saya mau tanya soal cucian.');

  return (
    <>
      <div className={cn('relative isolate min-h-dvh bg-canvas', trackedOrder && 'no-print')}>
      {/* Foto latar setinggi node 452:122 (645px) dan memudar ke canvas di bawah konten berikutnya. */}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-[560px] overflow-hidden sm:h-[645px]">
        <img
          src={heroSrc}
          alt=""
          width={1170}
          height={780}
          {...HERO_IMAGE_PRIORITY}
          decoding="async"
          className="h-full w-full scale-[1.04] object-cover object-[50%_40%] blur-[4.15px]"
        />
        {/* Lapisan gradasi persis node 452:122 */}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0)_0%,rgba(0,0,0,0.2)_56.25%,rgba(0,0,0,0)_100%),linear-gradient(180deg,rgba(240,244,249,0.85)_0%,rgba(190,193,197,0)_50%,rgba(219,223,228,0.85)_79.3%,rgba(229,233,238,0.95)_89.9%,#F0F4F9_100%)]" />
        {/* Tambahan di luar Figma: kontras teks putih Mockup 3 hanya ±2:1, scrim navy ini menaikkannya (style.md §8). */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_64%_40%_at_50%_44%,rgba(6,21,42,0.58),rgba(6,21,42,0)_74%)]" />
      </div>

      <header>
        <div className="mx-auto flex max-w-page items-center justify-between px-4 pt-4 sm:px-6 lg:px-0 lg:py-[23px]">
          <Link to="/" className="rounded-inset" aria-label="JB Laundry, beranda">
            <Wordmark className="h-[30px] sm:h-[35px]" />
          </Link>
          <nav aria-label="Bagian halaman" className="hidden md:block">
            <ul className="flex items-center gap-6">
              {SECTION_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="rounded-full py-2 text-ui font-medium text-ink transition-colors duration-150 ease-out hover:text-brand-700"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <Link
            to="/pickup"
            className="flex h-9 items-center rounded-full bg-white/90 px-3.5 text-[13px] font-semibold text-ink shadow-float md:hidden"
          >
            Form pick-up
          </Link>
        </div>

        <RevealGroup className="mx-auto flex max-w-[720px] flex-col items-center px-5 pb-20 pt-20 text-center sm:pb-[200px] sm:pt-[78px]">
          <RevealItem>
            <h1
              className={cn(
                'text-balance text-[32px] font-extrabold leading-[1.1] tracking-[-0.02em] text-white sm:text-display',
                HERO_TEXT_SHADOW
              )}
            >
              <span className="sm:block">Pakaian Bersih Maksimal, </span>
              Harimu Lebih Ringan.
            </h1>
          </RevealItem>
          <RevealItem>
            <p
              className={cn(
                'mt-4 max-w-[648px] text-pretty text-ui font-medium leading-[1.4] text-white',
                HERO_TEXT_SHADOW
              )}
            >
              JB Laundry merawat pakaian harian hingga bahan khusus dengan proses higienis, detergen ramah serat, dan
              hasil setrika rapi. Pakaian kembali segar, awet, dan siap langsung dipakai.
            </p>
          </RevealItem>
          <RevealItem className="mt-10 flex w-full justify-center">
            <TrackerPill
              query={receiptQuery}
              onQueryChange={(next) => {
                setReceiptQuery(next);
                if (lookupError) setLookupError(null);
              }}
              isTracking={isTracking}
              error={lookupError}
              onSubmit={handleTrackOrder}
            />
          </RevealItem>
        </RevealGroup>
      </header>

      <main className="mx-auto flex max-w-page flex-col gap-20 px-4 pb-24 sm:px-6 lg:gap-24 lg:px-0">
        {trackedOrder && trackedStatusMeta && (
          <section
            aria-label="Hasil pelacakan pesanan"
            className="-mt-10 mx-auto w-full max-w-[680px] rounded-surface border border-transparent bg-white p-6 shadow-raised sm:-mt-24 sm:p-8"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-caption font-semibold text-ink-3">Status live pesanan</p>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <h2 className="text-[24px] font-extrabold tabular-nums tracking-[-0.01em] text-ink">
                    {trackedOrder.tracking_code || `#${trackedOrder.order_code}`}
                  </h2>
                  {trackedOrder.tracking_code && (
                    <span className="text-caption font-semibold tabular-nums text-ink-3">
                      No. Nota #{trackedOrder.order_code}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex flex-col items-end gap-1">
                  <StatusDot tone={trackedStatusMeta.tone}>{trackedStatusMeta.label}</StatusDot>
                  <PaymentLabel status={isTrackedOrderPaid ? 'PAID' : 'UNPAID'} />
                </div>
                <button
                  type="button"
                  onClick={() => setTrackedOrder(null)}
                  aria-label="Tutup hasil pelacakan"
                  className="flex size-9 items-center justify-center rounded-full text-ink-3 transition-colors duration-150 ease-out hover:bg-canvas hover:text-ink [&_svg]:size-4"
                >
                  <X />
                </button>
              </div>
            </div>

            {trackedOrder.order_status === 'CANCELLED' ? (
              <div className="mt-5 flex items-start gap-2.5 rounded-inset bg-danger-soft px-4 py-3 text-ui text-danger">
                <XCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <p>
                  <span className="font-bold">Pesanan dibatalkan.</span>{' '}
                  {trackedOrder.status_reason || 'Hubungi kasir bila ada pertanyaan.'}
                </p>
              </div>
            ) : (
              <ol className="mt-6 grid grid-cols-4 gap-2" aria-label="Tahapan status pesanan">
                {(
                  [
                    'Diterima',
                    'Sedang Dicuci',
                    trackedOrder.order_source === 'WHATSAPP' ? 'Siap Diantar' : 'Siap Diambil',
                    'Selesai',
                  ] as const
                ).map((stepLabel, idx) => {
                  const isCompleted = idx < trackedStatusMeta.stepIndex;
                  const isActive = idx === trackedStatusMeta.stepIndex;
                  return (
                    <li key={stepLabel} className="flex flex-col items-center gap-1.5 text-center text-caption">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex size-6 items-center justify-center rounded-full border-2 bg-white',
                          isCompleted
                            ? 'border-brand-600 bg-brand-600 text-white'
                            : isActive
                            ? 'border-brand-600'
                            : 'border-ink/15'
                        )}
                      >
                        {isCompleted && <Check className="size-3.5" />}
                        {isActive && <span className="size-2 rounded-full bg-brand-600" />}
                      </span>
                      <span
                        className={cn(
                          isActive ? 'font-bold text-ink' : isCompleted ? 'font-semibold text-ink-2' : 'font-medium text-ink-3'
                        )}
                      >
                        {stepLabel}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}

            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-ink/[0.08] pt-5 text-ui sm:grid-cols-3">
              {trackedOrder.tracking_code && (
                <div>
                  <dt className="text-caption text-ink-3">Kode lacak</dt>
                  <dd className="mt-0.5 font-mono font-bold text-brand-700">
                    {trackedOrder.tracking_code}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-caption text-ink-3">No. nota</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-ink">#{trackedOrder.order_code}</dd>
              </div>
              {trackedCreatedInfo && (
                <div>
                  <dt className="text-caption text-ink-3">Tanggal masuk</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-ink">
                    {trackedCreatedInfo.shortDate} · {trackedCreatedInfo.timeWib}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-caption text-ink-3">Pembayaran</dt>
                <dd className="mt-0.5 font-semibold text-ink">{trackedPaymentLabel}</dd>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <dt className="text-caption text-ink-3">Estimasi selesai</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-ink">{trackedEstimateDisplay}</dd>
              </div>
            </dl>

            <div className="mt-5 divide-y divide-ink/[0.06] border-t border-ink/[0.08] pt-2 text-ui">
              {trackedOrder.service.weight_kg > 0 && trackedOrder.pricing.kiloan_subtotal > 0 && (
                <div className="flex items-start justify-between gap-4 py-2.5">
                  <div>
                    <p className="font-semibold text-ink">Kiloan · {trackedServiceTitle}</p>
                    <p className="mt-0.5 text-caption tabular-nums text-ink-3">
                      {trackedOrder.service.laundry_type} · {formatWeightId(trackedOrder.service.weight_kg)} kg ×{' '}
                      {formatRupiah(trackedOrder.pricing.price_per_kg)}
                    </p>
                  </div>
                  <p className="shrink-0 font-semibold tabular-nums text-ink">
                    {formatRupiah(trackedOrder.pricing.kiloan_subtotal)}
                  </p>
                </div>
              )}

              {trackedOrder.pricing.additional_fee > 0 && (
                <div className="flex items-start justify-between gap-4 py-2.5">
                  <div>
                    <p className="font-semibold text-ink">{trackedOrder.service.additional_service_name}</p>
                    <p className="mt-0.5 text-caption text-ink-3">Biaya flat per nota</p>
                  </div>
                  <p className="shrink-0 font-semibold tabular-nums text-ink">
                    {formatRupiah(trackedOrder.pricing.additional_fee)}
                  </p>
                </div>
              )}

              {trackedSatuanItems.map((entry) => (
                <div key={`track-satuan-${entry.item.id}-${entry.item.name}`} className="flex items-start justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">Satuan · {entry.item.name}</p>
                    <p className="mt-0.5 text-caption tabular-nums text-ink-3">
                      {entry.quantity} × {formatRupiah(entry.item.price)}
                    </p>
                  </div>
                  <p className="shrink-0 font-semibold tabular-nums text-ink">
                    {formatRupiah(entry.subtotal)}
                  </p>
                </div>
              ))}

              {trackedDryCleanItems.map((entry) => (
                <div key={`track-dc-${entry.item.id}-${entry.item.name}`} className="flex items-start justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">Dry clean · {entry.item.name}</p>
                    <p className="mt-0.5 text-caption tabular-nums text-ink-3">
                      {entry.quantity} × {formatRupiah(entry.item.price)}
                    </p>
                  </div>
                  <p className="shrink-0 font-semibold tabular-nums text-ink">
                    {formatRupiah(entry.subtotal)}
                  </p>
                </div>
              ))}

              {trackedUnitemizedSatuan > 0 && (
                <div className="flex items-start justify-between gap-4 py-2.5">
                  <div>
                    <p className="font-semibold text-ink">Cucian Satuan</p>
                    <p className="mt-0.5 text-caption text-ink-3">Sesuai item pada nota</p>
                  </div>
                  <p className="shrink-0 font-semibold tabular-nums text-ink">
                    {formatRupiah(trackedUnitemizedSatuan)}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-3 flex flex-col gap-1.5 rounded-inset bg-canvas px-4 py-3.5 tabular-nums">
              <div className="flex items-baseline justify-between gap-4">
                <span className="text-section font-bold text-ink">Total tagihan</span>
                <span className="text-[24px] font-extrabold text-ink">
                  {formatRupiah(trackedOrder.pricing.total_price)}
                </span>
              </div>
              {trackedOrder.payment.amount_paid > 0 && trackedOrder.payment.amount_due > 0 && (
                <div className="flex items-center justify-between text-caption text-ink-2">
                  <span>Dibayar: {formatRupiah(trackedOrder.payment.amount_paid)}</span>
                  <span className="font-semibold text-warning">
                    Sisa: {formatRupiah(trackedOrder.payment.amount_due)}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={isTracking}
                  onClick={() =>
                    void fetchLiveTrack(
                      trackedOrder.matched_by === 'ORDER_ID' && trackedOrder.id
                        ? trackedOrder.id
                        : trackedOrder.tracking_code || trackedOrder.order_code
                    )
                  }
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-semibold text-brand-700 shadow-ring transition-colors duration-150 ease-out hover:bg-brand-50 disabled:opacity-55 [&_svg]:size-4"
                >
                  <RefreshCw aria-hidden="true" className={cn(isTracking && 'motion-safe:animate-spin')} />
                  <span>Perbarui Status</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-semibold text-ink-2 shadow-ring transition-colors duration-150 ease-out hover:text-ink [&_svg]:size-4"
                >
                  <Download aria-hidden="true" />
                  <span>Download Nota</span>
                </button>
              </div>
              {trackedOrder.id && (
                <Link
                  to={`/nota/${encodeURIComponent(trackedOrder.id)}`}
                  className="inline-flex items-center gap-1.5 text-ui font-semibold text-brand-700 underline-offset-4 hover:underline [&_svg]:size-4"
                >
                  <span>Lihat nota lengkap</span>
                  <ExternalLink aria-hidden="true" />
                </Link>
              )}
            </div>
          </section>
        )}
        <section id="layanan" aria-labelledby="layanan-title" className="scroll-mt-6">
          <h2 id="layanan-title" className="text-page font-bold text-ink">
            Titip dari rumah, atau mampir ke outlet
          </h2>
          <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <Link
              to="/pickup"
              className="group flex flex-col justify-between gap-10 rounded-surface border border-transparent bg-brand-600 p-6 text-white shadow-ring transition-[transform,box-shadow] duration-200 ease-out hover:shadow-raised motion-safe:hover:-translate-y-0.5 sm:p-8"
            >
              <div>
                <Truck aria-hidden="true" className="size-6 text-white/80" />
                <h3 className="mt-5 text-[22px] font-bold leading-tight">Antar-jemput</h3>
                <p className="mt-2 max-w-[44ch] text-body text-white/85">
                  Isi form pick-up tanpa login. Kurir menjemput dari pos atau rumah, harga final setelah cucian
                  ditimbang di outlet.
                </p>
              </div>
              <span className="inline-flex h-11 w-fit items-center gap-2 rounded-full bg-white px-5 text-[15px] font-semibold text-brand-700 transition-transform duration-150 ease-out group-active:scale-[0.98]">
                Isi form pick-up
                <ArrowRight aria-hidden="true" className="size-[18px]" />
              </span>
            </Link>

            <div className="flex flex-col rounded-surface border border-transparent bg-white shadow-ring">
              <div className="flex gap-4 p-6">
                <Store aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink-3" />
                <div className="min-w-0">
                  <h3 className="text-section font-bold text-ink">Titip langsung di outlet</h3>
                  <p className="mt-1 text-ui text-ink-2">{OUTLET_HOURS}</p>
                  <p className="mt-0.5 text-ui text-ink-3">{OUTLET_ADDRESS}</p>
                </div>
              </div>
              <div className="flex gap-4 border-t border-ink/[0.08] p-6">
                <ReceiptText aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink-3" />
                <div className="min-w-0">
                  <h3 className="text-section font-bold text-ink">Pantau lewat nota digital</h3>
                  <p className="mt-1 text-ui text-ink-2">
                    Masukkan kode lacak 8 karakter atau buka tautan nota yang dikirim kasir lewat WhatsApp.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="keunggulan" aria-labelledby="keunggulan-title" className="scroll-mt-6">
          <h2 id="keunggulan-title" className="text-page font-bold text-ink">
            Yang Anda dapat di setiap pesanan
          </h2>
          <dl className="mt-6 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div key={feature.title} className="flex gap-4">
                  <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-brand-600" />
                  <div>
                    <dt className="text-section font-bold text-ink">{feature.title}</dt>
                    <dd className="mt-1 max-w-[46ch] text-body text-ink-2">{feature.body}</dd>
                  </div>
                </div>
              );
            })}
          </dl>
        </section>

        <section id="harga" aria-labelledby="harga-title" className="scroll-mt-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="harga-title" className="text-page font-bold text-ink">
              Tarif kiloan
            </h2>
            <p className="text-ui text-ink-3">Harga final dihitung setelah ditimbang di outlet.</p>
          </div>
          <div className="mt-6 rounded-surface border border-transparent bg-white shadow-ring">
            <TariffTable catalog={catalog} />
            {catalog?.source === 'fallback' && (
              <p className="border-t border-ink/[0.08] px-5 py-3 text-caption text-ink-3 sm:px-6">
                Tarif acuan; server tarif belum terjangkau. Konfirmasi harga ke kasir.
              </p>
            )}
          </div>
        </section>

        <section id="bantuan" aria-labelledby="bantuan-title" className="scroll-mt-6">
          <h2 id="bantuan-title" className="text-page font-bold text-ink">
            Cara titip antar-jemput
          </h2>
          <ol className="mt-6 grid gap-8 sm:grid-cols-3 sm:gap-6">
            {HOW_IT_WORKS.map((item) => (
              <li key={item.step} className="relative flex gap-4 sm:flex-col sm:gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-ui font-bold text-brand-700 shadow-ring"
                >
                  {item.step}
                </span>
                <div>
                  <h3 className="text-section font-bold text-ink">{item.title}</h3>
                  <p className="mt-1 text-body text-ink-2">{item.body}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-10 flex flex-col gap-4 rounded-surface border border-transparent bg-white p-6 shadow-ring sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-section font-bold text-ink">Masih ada pertanyaan?</p>
              <p className="mt-1 text-ui text-ink-3">
                WhatsApp outlet {OUTLET_WA_DISPLAY} · {OUTLET_HOURS}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:flex">
              <button
                type="button"
                onClick={openChatWidget}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-transparent bg-white px-5 text-[15px] font-semibold text-ink shadow-ring transition-[transform,box-shadow,background-color] duration-150 ease-out hover:bg-brand-50 hover:shadow-ring-hover active:scale-[0.98]"
              >
                <img src={mascotSrc} alt="" width={18} height={18} className="size-[18px]" />
                Tanya CS
              </button>
              <a
                href={waLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-success px-5 text-[15px] font-semibold text-white transition-[transform,background-color] duration-150 ease-out hover:bg-[#055C38] active:scale-[0.98]"
              >
                <MessageCircle aria-hidden="true" className="size-[18px]" />
                Chat WhatsApp
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-ink/[0.07]">
        <div className="mx-auto flex max-w-page flex-col gap-4 px-4 py-8 text-ui text-ink-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-0">
          <div className="flex items-start gap-2">
            <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{OUTLET_ADDRESS}</span>
          </div>
          <Link to="/login" className="font-semibold text-ink-2 underline-offset-4 hover:text-ink hover:underline">
            Masuk sebagai kasir atau pemilik
          </Link>
        </div>
      </footer>
    </div>

    {trackedOrder && trackedStatusMeta && (
      <div className="hidden print:block bg-white text-ink max-w-[540px] mx-auto py-4 space-y-5">
        <header className="text-center flex flex-col items-center gap-1.5">
          <Wordmark className="h-[32px]" />
          <h1 className="text-lg font-bold text-ink">{OUTLET_NAME} — Java Brothers</h1>
          <p className="text-xs text-ink-3 leading-[18px]">
            Laundry kiloan &amp; satuan · {OUTLET_ADDRESS}
          </p>
          <p className="text-xs text-ink-3 leading-[18px]">
            WhatsApp outlet {OUTLET_WA_DISPLAY} · {OUTLET_HOURS}
          </p>
        </header>

        <article className="bg-white border border-ink/15 rounded-surface p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-ink-3">Nota digital</p>
              <h2 className="text-xl font-bold text-ink tabular-nums mt-0.5">
                #{trackedOrder.order_code}
              </h2>
              {trackedOrder.tracking_code && (
                <p className="text-xs text-ink-3 mt-0.5">
                  Kode Lacak:{' '}
                  <span className="font-mono font-bold text-brand-700">{trackedOrder.tracking_code}</span>
                </p>
              )}
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <StatusDot tone={trackedStatusMeta.tone}>{trackedStatusMeta.label}</StatusDot>
              <PaymentLabel status={isTrackedOrderPaid ? 'PAID' : 'UNPAID'} />
            </div>
          </div>

          {trackedOrder.order_status === 'CANCELLED' ? (
            <p className="text-xs text-danger bg-danger-soft rounded-inset px-3 py-2">
              Pesanan dibatalkan
              {trackedOrder.status_reason ? `: ${trackedOrder.status_reason}` : '.'}
            </p>
          ) : (
            <div className="grid grid-cols-4 gap-1 pt-0.5">
              {(
                [
                  'Diterima',
                  'Sedang Dicuci',
                  trackedOrder.order_source === 'WHATSAPP' ? 'Siap Diantar' : 'Siap Diambil',
                  'Selesai',
                ] as const
              ).map((stepLabel, idx) => {
                const isCompleted = idx < trackedStatusMeta.stepIndex;
                const isActive = idx === trackedStatusMeta.stepIndex;
                return (
                  <div key={stepLabel} className="flex flex-col items-center gap-1.5 text-center">
                    <div
                      className={cn(
                        'w-6 h-6 rounded-full flex items-center justify-center shrink-0',
                        isCompleted
                          ? 'bg-brand-600 text-white'
                          : isActive
                          ? 'bg-brand-100 border-2 border-brand-600'
                          : 'bg-white border-[1.5px] border-ink/20'
                      )}
                    >
                      {isCompleted && <Check className="w-3.5 h-3.5" />}
                    </div>
                    <span
                      className={cn(
                        'text-[11px] leading-[15px]',
                        isActive ? 'font-bold text-brand-700' : isCompleted ? 'font-medium text-ink-2' : 'text-ink-3'
                      )}
                    >
                      {stepLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="h-px bg-ink/10" />

          <div className="grid grid-cols-2 gap-y-3.5 gap-x-4 text-sm">
            {trackedOrder.tracking_code && (
              <div>
                <p className="text-xs text-ink-3">Kode Lacak</p>
                <p className="font-mono font-bold text-brand-700 mt-0.5">{trackedOrder.tracking_code}</p>
              </div>
            )}
            <div>
              <p className="text-xs text-ink-3">No. Nota</p>
              <p className="font-semibold text-ink tabular-nums mt-0.5">#{trackedOrder.order_code}</p>
            </div>
            <div>
              <p className="text-xs text-ink-3">Status Cucian</p>
              <p className="font-semibold text-ink mt-0.5">{trackedStatusMeta.label}</p>
            </div>
            {trackedCreatedInfo && (
              <div>
                <p className="text-xs text-ink-3">Tanggal masuk</p>
                <p className="font-semibold text-ink mt-0.5 tabular-nums">
                  {trackedCreatedInfo.shortDate} · {trackedCreatedInfo.timeWib}
                </p>
              </div>
            )}
            <div>
              <p className="text-xs text-ink-3">Pembayaran</p>
              <p className="font-semibold text-ink mt-0.5">{trackedPaymentLabel}</p>
            </div>
            <div>
              <p className="text-xs text-ink-3">Estimasi selesai</p>
              <p className="font-semibold text-ink mt-0.5 tabular-nums">{trackedEstimateDisplay}</p>
            </div>
          </div>

          <div className="h-px bg-ink/10" />

          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-ink-3">
              <span>Rincian</span>
              <span>Jumlah</span>
            </div>

            {trackedOrder.service.weight_kg > 0 && trackedOrder.pricing.kiloan_subtotal > 0 && (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-ink">Kiloan · {trackedServiceTitle}</p>
                  <p className="text-xs text-ink-3 tabular-nums">
                    {trackedOrder.service.laundry_type} · {formatWeightId(trackedOrder.service.weight_kg)} kg ×{' '}
                    {formatRupiah(trackedOrder.pricing.price_per_kg)}
                  </p>
                </div>
                <p className="text-sm font-semibold text-ink tabular-nums">
                  {formatRupiah(trackedOrder.pricing.kiloan_subtotal)}
                </p>
              </div>
            )}

            {trackedOrder.pricing.additional_fee > 0 && (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-ink">{trackedOrder.service.additional_service_name}</p>
                  <p className="text-xs text-ink-3">Biaya flat per nota</p>
                </div>
                <p className="text-sm font-semibold text-ink tabular-nums">
                  {formatRupiah(trackedOrder.pricing.additional_fee)}
                </p>
              </div>
            )}

            {trackedSatuanItems.map((entry) => (
              <div key={`print-satuan-${entry.item.id}-${entry.item.name}`} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">Satuan · {entry.item.name}</p>
                  <p className="text-xs text-ink-3 tabular-nums">
                    {entry.quantity} × {formatRupiah(entry.item.price)}
                  </p>
                </div>
                <p className="text-sm font-semibold text-ink tabular-nums shrink-0">
                  {formatRupiah(entry.subtotal)}
                </p>
              </div>
            ))}

            {trackedDryCleanItems.map((entry) => (
              <div key={`print-dc-${entry.item.id}-${entry.item.name}`} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">Dry clean · {entry.item.name}</p>
                  <p className="text-xs text-ink-3 tabular-nums">
                    {entry.quantity} × {formatRupiah(entry.item.price)}
                  </p>
                </div>
                <p className="text-sm font-semibold text-ink tabular-nums shrink-0">
                  {formatRupiah(entry.subtotal)}
                </p>
              </div>
            ))}

            {trackedUnitemizedSatuan > 0 && (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-ink">Cucian Satuan</p>
                  <p className="text-xs text-ink-3">Sesuai item pada nota</p>
                </div>
                <p className="text-sm font-semibold text-ink tabular-nums">
                  {formatRupiah(trackedUnitemizedSatuan)}
                </p>
              </div>
            )}

            <div className="border-t border-dashed border-ink/20 my-1" />

            <div className="rounded-inset bg-canvas px-4 py-3.5 flex items-center justify-between">
              <span className="text-base font-bold text-ink">Total</span>
              <span className="text-[28px] font-bold text-ink tabular-nums">
                {formatRupiah(trackedOrder.pricing.total_price)}
              </span>
            </div>

            {trackedOrder.payment.amount_paid > 0 && (
              <div className="space-y-1.5 pt-1 text-sm text-ink-2">
                <div className="flex items-center justify-between">
                  <span>Sudah dibayar</span>
                  <span className="tabular-nums">{formatRupiah(trackedOrder.payment.amount_paid)}</span>
                </div>
                {trackedOrder.payment.amount_due > 0 && (
                  <div className="flex items-center justify-between font-semibold text-warning">
                    <span>Sisa tagihan</span>
                    <span className="tabular-nums">{formatRupiah(trackedOrder.payment.amount_due)}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </article>

        <section className="bg-white border border-ink/15 rounded-surface p-5 space-y-2">
          <h3 className="text-sm font-bold text-ink">Ketentuan pengambilan</h3>
          <ul className="text-xs text-ink-2 space-y-1 list-disc pl-4 leading-[18px]">
            <li>Tunjukkan nota ini (layar HP atau cetak) saat mengambil cucian.</li>
            <li>Cek cucian di tempat. Keluhan paling lambat 1×24 jam setelah diambil.</li>
            <li>Cucian yang tidak diambil lebih dari 30 hari di luar tanggung jawab kami.</li>
          </ul>
        </section>
      </div>
    )}
    </>
  );
}

export default CustomerHomePage;
