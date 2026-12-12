import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Banknote,
  Check,
  ClipboardList,
  Clock,
  Download,
  Loader2,
  MapPin,
  MessageCircle,
  ReceiptText,
  RefreshCw,
  Scale,
  Search,
} from 'lucide-react';
import { Badge, BadgeVariant } from '../components/ui/badge';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { TariffCatalog } from '../types/pos';
import { DEFAULT_TARIFF_CATALOG, SATUAN_CATALOG } from '../utils/pricing';
import {
  formatCompletionEstimate,
  formatIndonesianDateInfo,
  formatRupiah,
  formatWeightId,
  getPaymentMethodLabel,
} from '../utils/format';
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
} from '../config/outlet';

const HOW_IT_WORKS_STEPS = [
  {
    id: 'step-1',
    icon: ClipboardList,
    title: '1. Isi Form / Scan QR Pos',
    description: 'Catat nama, no. WA, jenis totebag, dan jumlah potong baju.',
  },
  {
    id: 'step-2',
    icon: Scale,
    title: '2. Jemput & Timbang di Outlet',
    description: 'Kurir mengambil cucian dan kasir menimbang berat aktual.',
  },
  {
    id: 'step-3',
    icon: ReceiptText,
    title: '3. Terima Nota Digital via WA',
    description: 'Pantau status cucian & bayar Cash, QRIS, atau Transfer BCA.',
  },
] as const;

function getTrackedStatusMeta(track: BackendPublicOrderTrack): {
  label: string;
  variant: BadgeVariant;
  stepIndex: number;
} {
  const upper = (track.order_status || '').toUpperCase();
  if (upper === 'CANCELLED') return { label: 'Dibatalkan', variant: 'danger', stepIndex: -1 };
  if (upper === 'PROCESSING') return { label: 'Sedang Dicuci', variant: 'warning', stepIndex: 1 };
  if (upper === 'READY') {
    return {
      label: track.order_source === 'WHATSAPP' ? 'Siap Diantar' : 'Siap Diambil',
      variant: 'info',
      stepIndex: 2,
    };
  }
  if (upper === 'COMPLETED') return { label: 'Selesai', variant: 'success', stepIndex: 4 };
  return { label: 'Diterima', variant: 'neutral', stepIndex: 0 };
}

function extractTrackReference(rawInput: string): string {
  const trimmed = rawInput.trim();
  const notaUuidMatch = trimmed.match(
    /\/nota\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
  );
  if (notaUuidMatch) {
    return notaUuidMatch[1];
  }
  return trimmed.replace(/^#/, '').trim();
}

export function CustomerHomePage(): JSX.Element {
  const { openChatWidget } = useApp();

  const [tariffCatalog, setTariffCatalog] = useState<TariffCatalog>(DEFAULT_TARIFF_CATALOG);
  const [receiptQuery, setReceiptQuery] = useState<string>('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [trackedOrder, setTrackedOrder] = useState<BackendPublicOrderTrack | null>(null);
  const [isTracking, setIsTracking] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    fetchTariffCatalog().then((cat) => {
      if (active) setTariffCatalog(cat);
    });
    return () => {
      active = false;
    };
  }, []);

  const bedCoverPrice =
    SATUAN_CATALOG.find((item) => item.id === 'bed-cover')?.price ?? 45000;

  const fetchLiveTrack = async (rawReference: string): Promise<void> => {
    const cleaned = extractTrackReference(rawReference);
    if (!cleaned) {
      setTrackedOrder(null);
      setLookupError('Masukkan kode nota terlebih dahulu.');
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
          : 'Pesanan dengan kode nota tersebut tidak ditemukan.';
      setTrackedOrder(null);
      setLookupError(message);
    } finally {
      setIsTracking(false);
    }
  };

  const handleTrackOrder = (e: React.FormEvent): void => {
    e.preventDefault();
    void fetchLiveTrack(receiptQuery);
  };

  const trackedStatusMeta = trackedOrder ? getTrackedStatusMeta(trackedOrder) : null;
  const trackedCreatedInfo = trackedOrder
    ? formatIndonesianDateInfo(new Date(trackedOrder.created_at))
    : null;
  const trackedEstimateInfo = trackedOrder?.estimated_completion_at
    ? formatCompletionEstimate(new Date(trackedOrder.estimated_completion_at), 0)
    : null;
  const trackedServiceTitle = trackedOrder
    ? trackedOrder.service.laundry_type === 'KHUSUS'
      ? trackedOrder.service.additional_service_name
      : trackedOrder.service.additional_service === 'LAINNYA'
      ? 'Cuci Saja'
      : trackedOrder.service.laundry_type_name
    : '';
  const trackedPaymentLabel = trackedOrder
    ? trackedOrder.payment.methods.length > 0
      ? trackedOrder.payment.methods.map((m) => getPaymentMethodLabel(m)).join(' + ')
      : trackedOrder.payment.status === 'PAID'
      ? 'Lunas'
      : 'Bayar saat pengambilan'
    : '';

  const tariffRows = [
    {
      id: 'reguler',
      label: `${tariffCatalog.complete.REGULER.label} · ${tariffCatalog.complete.REGULER.durationLabel}`,
      priceText: `${formatRupiah(tariffCatalog.complete.REGULER.pricePerKg)}/kg`,
      highlighted: false,
    },
    {
      id: 'express',
      label: `${tariffCatalog.complete.EXPRESS.label} · ${tariffCatalog.complete.EXPRESS.durationLabel}`,
      priceText: `${formatRupiah(tariffCatalog.complete.EXPRESS.pricePerKg)}/kg`,
      highlighted: true,
    },
    {
      id: 'kilat',
      label: `${tariffCatalog.complete.KILAT.label} · ${tariffCatalog.complete.KILAT.durationLabel}`,
      priceText: `${formatRupiah(tariffCatalog.complete.KILAT.pricePerKg)}/kg`,
      highlighted: false,
    },
    {
      id: 'bed-cover',
      label: 'Bed cover · Satuan',
      priceText: `${formatRupiah(bedCoverPrice)}/pcs`,
      highlighted: false,
    },
  ];

  return (
    <>
      <div className={cn('min-h-screen bg-slate-50 flex flex-col', trackedOrder && 'no-print')}>
      {/* Top Navigation (Desktop 72px, Mobile 64px) */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 h-16 lg:h-[72px] flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 lg:gap-3 min-w-0">
            <div className="w-9 h-9 lg:w-10 lg:h-10 rounded-[10px] bg-brand-600 text-white flex items-center justify-center font-extrabold text-[13px] lg:text-[15px] shrink-0">
              JB
            </div>
            <div className="min-w-0">
              <p className="text-sm lg:text-base font-bold text-slate-900 leading-[19.6px] lg:leading-[22.4px] truncate">
                JB Laundry
              </p>
              <p className="text-[11px] lg:text-xs text-slate-500 leading-[15px] lg:leading-[18px] truncate">
                Java Brothers · Duren Sawit
              </p>
            </div>
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-3 lg:pt-11 pb-24 lg:pb-16 flex flex-col gap-3 lg:gap-6">
        {/* Top 2-Column Section */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_460px] gap-3 lg:gap-5 items-stretch">
          {/* Left Hero Quick Action Card */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 lg:p-9 flex flex-col justify-center gap-2.5 lg:gap-5">
            <div className="inline-flex items-center gap-2 self-start h-7 px-3 rounded-full bg-green-100 text-green-700 text-[11px] lg:text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-green-600 shrink-0" />
              <span>Layanan Antar-Jemput &amp; Outlet Aktif</span>
            </div>

            <h1 className="text-[25px] lg:text-[42px] font-extrabold text-slate-900 leading-[1.15] tracking-[-0.02em]">
              Laundry Cepat, Tanpa Login
            </h1>

            <p className="text-[13px] lg:text-base text-slate-600 leading-[19.5px] lg:leading-[25.6px]">
              Titip cucian antar-jemput (Pos Wisma Sani / rumah) atau cek status nota digital
              langsung dari HP.
            </p>

            <div className="flex items-center gap-2 lg:gap-3 pt-0.5 lg:pt-1">
              <Link
                to="/pickup"
                className="flex-1 sm:flex-none h-11 lg:h-12 px-3.5 lg:px-5 rounded-lg bg-brand-600 hover:bg-brand-800 text-white text-[13px] lg:text-[15px] font-semibold inline-flex items-center justify-center gap-1.5 lg:gap-2 whitespace-nowrap transition-colors"
              >
                <span>Isi Form Pick-Up</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>

              <button
                type="button"
                onClick={openChatWidget}
                className="flex-1 sm:flex-none h-11 lg:h-12 px-3.5 lg:px-5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-[13px] lg:text-[15px] font-semibold inline-flex items-center justify-center gap-1.5 lg:gap-2 whitespace-nowrap transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-brand-600 shrink-0" />
                <span>Tanya CS AI</span>
              </button>
            </div>

            {/* Footer Info (Desktop only, sesuai Figma 322:785) */}
            <div className="hidden lg:flex items-center gap-5 border-t border-slate-200 pt-4 mt-1 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>Buka setiap hari 07.00–21.00</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                <span>Jl. Raya Duren Sawit No. 21</span>
              </span>
            </div>
          </section>

          {/* Right Column: Lacak Status Cucian + Daftar Tarif Layanan */}
          <div className="flex flex-col gap-3 lg:gap-4">
            {/* Card 1: Lacak Status Cucian */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 lg:p-6 flex flex-col gap-2.5 lg:gap-3">
              <div className="flex items-center gap-2">
                <Search className="w-[18px] h-[18px] text-brand-600 shrink-0" />
                <h2 className="text-base lg:text-lg font-bold text-slate-900">
                  Lacak Status Cucian
                </h2>
              </div>

              <p className="text-xs lg:text-[13px] text-slate-600 leading-[18px] lg:leading-[19.5px]">
                Masukkan kode nota dari WhatsApp untuk lihat progres timbang, cuci, dan tagihan.
              </p>

              <form onSubmit={handleTrackOrder} className="flex items-center gap-2">
                <input
                  type="text"
                  value={receiptQuery}
                  onChange={(e) => {
                    setReceiptQuery(e.target.value);
                    if (lookupError) setLookupError(null);
                  }}
                  placeholder="JBL-20261210-001"
                  aria-label="Masukkan kode nota"
                  className="flex-1 min-w-0 h-11 rounded-lg border border-slate-300 bg-white px-3.5 font-mono text-[13px] lg:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-600"
                />
                <button
                  type="submit"
                  disabled={isTracking}
                  className="h-11 px-5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold shrink-0 inline-flex items-center gap-1.5 transition-colors"
                >
                  {isTracking && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Cek</span>
                </button>
              </form>

              {lookupError && (
                <div className="text-xs text-rose-600">
                  <span>{lookupError}</span>
                </div>
              )}

              {trackedOrder && trackedStatusMeta && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">Status Live Pesanan</p>
                      <p className="text-sm font-bold text-slate-900 tabular-nums">
                        #{trackedOrder.order_code}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <Badge variant={trackedStatusMeta.variant}>{trackedStatusMeta.label}</Badge>
                      <Badge variant={trackedOrder.payment_status === 'PAID' ? 'success' : 'warning'}>
                        {trackedOrder.payment_status === 'PAID' ? 'Lunas' : 'Belum Lunas'}
                      </Badge>
                    </div>
                  </div>

                  {trackedOrder.order_status === 'CANCELLED' ? (
                    <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-2">
                      Pesanan dibatalkan
                      {trackedOrder.status_reason ? `: ${trackedOrder.status_reason}` : '.'}
                    </p>
                  ) : (
                    <div className="grid grid-cols-4 gap-1" aria-label="Tahapan status pesanan">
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
                          <div key={stepLabel} className="flex flex-col items-center gap-1 text-center">
                            <div
                              className={cn(
                                'w-5 h-5 rounded-full flex items-center justify-center shrink-0',
                                isCompleted
                                  ? 'bg-brand-600 text-white'
                                  : isActive
                                  ? 'bg-brand-100 border-2 border-brand-600'
                                  : 'bg-white border border-slate-300'
                              )}
                            >
                              {isCompleted && <Check className="w-3 h-3" strokeWidth={2.5} />}
                            </div>
                            <span
                              className={cn(
                                'text-[10.5px] leading-tight',
                                isActive
                                  ? 'font-bold text-brand-700'
                                  : isCompleted
                                  ? 'font-medium text-slate-600'
                                  : 'text-slate-400'
                              )}
                            >
                              {stepLabel}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-col gap-1 text-xs border-t border-slate-200 pt-2">
                    {trackedCreatedInfo && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Tanggal masuk</span>
                        <span className="font-semibold text-slate-900 tabular-nums">
                          {trackedCreatedInfo.shortDate} · {trackedCreatedInfo.timeWib}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Pembayaran</span>
                      <span className="font-semibold text-slate-900">{trackedPaymentLabel}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Estimasi selesai</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {trackedEstimateInfo
                          ? `${trackedEstimateInfo.dateLabel} · ${trackedEstimateInfo.timeLabel.replace(
                              'pukul ',
                              ''
                            )}`
                          : '-'}
                      </span>
                    </div>
                  </div>

                  {/* Rincian Biaya */}
                  <div className="border-t border-slate-200 pt-2.5 flex flex-col gap-2 text-xs">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                      <span>Rincian Biaya</span>
                      <span>Jumlah</span>
                    </div>

                    {trackedOrder.service.weight_kg > 0 &&
                      trackedOrder.pricing.kiloan_subtotal > 0 && (
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">
                              Kiloan · {trackedServiceTitle}
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {trackedOrder.service.laundry_type} ·{' '}
                              {formatWeightId(trackedOrder.service.weight_kg)} kg ×{' '}
                              {formatRupiah(trackedOrder.pricing.price_per_kg)}
                            </p>
                          </div>
                          <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                            {formatRupiah(trackedOrder.pricing.kiloan_subtotal)}
                          </span>
                        </div>
                      )}

                    {trackedOrder.pricing.additional_fee > 0 && (
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900">
                            {trackedOrder.service.additional_service_name}
                          </p>
                          <p className="text-[11px] text-slate-500">Biaya flat per nota</p>
                        </div>
                        <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                          {formatRupiah(trackedOrder.pricing.additional_fee)}
                        </span>
                      </div>
                    )}

                    {trackedOrder.pricing.satuan_price > 0 && (
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900">Cucian Satuan</p>
                          <p className="text-[11px] text-slate-500">Sesuai item pada nota</p>
                        </div>
                        <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                          {formatRupiah(trackedOrder.pricing.satuan_price)}
                        </span>
                      </div>
                    )}

                    <div className="border-t border-dashed border-slate-300 pt-2 flex items-center justify-between">
                      <span className="font-bold text-slate-900">Total Tagihan</span>
                      <span className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatRupiah(trackedOrder.pricing.total_price)}
                      </span>
                    </div>

                    {trackedOrder.payment.amount_paid > 0 &&
                      trackedOrder.payment.amount_due > 0 && (
                        <div className="flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
                          <span>
                            Dibayar: {formatRupiah(trackedOrder.payment.amount_paid)}
                          </span>
                          <span className="font-semibold text-amber-700">
                            Sisa: {formatRupiah(trackedOrder.payment.amount_due)}
                          </span>
                        </div>
                      )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={isTracking}
                      onClick={() => void fetchLiveTrack(trackedOrder.order_code)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:underline disabled:opacity-60"
                    >
                      <RefreshCw className={cn('w-3.5 h-3.5', isTracking && 'animate-spin')} />
                      <span>Perbarui Status</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-brand-600"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Nota</span>
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Card 2: Daftar Tarif Layanan */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 lg:p-6 flex flex-col gap-2.5 lg:gap-3 flex-1">
              <div className="flex items-center gap-2">
                <Banknote className="w-[18px] h-[18px] text-brand-600 shrink-0" />
                <h2 className="text-base lg:text-lg font-bold text-slate-900">
                  Daftar Tarif Layanan
                </h2>
              </div>

              <div className="flex flex-col gap-2">
                {tariffRows.map((row) => (
                  <div
                    key={row.id}
                    className={cn(
                      'flex items-center justify-between gap-3 text-[13px] lg:text-sm',
                      row.highlighted
                        ? 'bg-brand-50 rounded-lg px-2.5 py-2'
                        : 'py-0.5'
                    )}
                  >
                    <span
                      className={cn(
                        row.highlighted
                          ? 'text-brand-800 font-semibold'
                          : 'text-slate-700'
                      )}
                    >
                      {row.label}
                    </span>
                    <span
                      className={cn(
                        'tabular-nums shrink-0',
                        row.highlighted
                          ? 'text-brand-600 font-bold'
                          : 'text-slate-900 font-semibold'
                      )}
                    >
                      {row.priceText}
                    </span>
                  </div>
                ))}
              </div>

              <p className="text-[11px] lg:text-xs text-slate-500 leading-4 lg:leading-[18px]">
                Harga final kiloan dihitung setelah ditimbang di outlet.
              </p>
            </section>
          </div>
        </div>

        {/* Bottom Section: Cara Titip Laundry Antar-Jemput */}
        {/* Desktop View: 3 Horizontal Cards (icon di kiri + teks di kanan sesuai Figma 334:3138) */}
        <section className="hidden lg:flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-slate-900 leading-[25.2px]">
            Cara Titip Laundry Antar-Jemput
          </h2>
          <div className="grid grid-cols-3 gap-4">
            {HOW_IT_WORKS_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <article
                  key={step.id}
                  className="bg-white border border-slate-200 rounded-xl p-[18px] flex items-start gap-3"
                >
                  <div className="w-10 h-10 rounded-[10px] bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex flex-col gap-1">
                    <h3 className="text-[15px] font-bold text-slate-900 leading-[22.5px]">
                      {step.title}
                    </h3>
                    <p className="text-[13px] text-slate-600 leading-[19.5px]">
                      {step.description}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Mobile View: Single Card with Divided List */}
        <section className="lg:hidden bg-white border border-slate-200 rounded-xl px-3.5 py-3 flex flex-col">
          <h2 className="text-sm font-bold text-slate-900 pb-2">
            Cara Titip Laundry Antar-Jemput
          </h2>
          {HOW_IT_WORKS_STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <div
                key={step.id}
                className={cn(
                  'flex items-start gap-2.5 py-2.5',
                  index > 0 && 'border-t border-slate-200'
                )}
              >
                <div className="w-[34px] h-[34px] rounded-[9px] bg-brand-50 text-brand-600 flex items-center justify-center shrink-0 mt-0.5">
                  <Icon className="w-[18px] h-[18px]" />
                </div>
                <div className="min-w-0 flex flex-col gap-0.5">
                  <h3 className="text-[13px] font-bold text-slate-900 leading-[18.2px]">
                    {step.title}
                  </h3>
                  <p className="text-[11.5px] text-slate-600 leading-[16.1px]">
                    {step.description}
                  </p>
                </div>
              </div>
            );
          })}
        </section>
      </main>
    </div>

    {trackedOrder && trackedStatusMeta && (
      <div className="hidden print:block bg-white text-slate-900 max-w-[540px] mx-auto py-4 space-y-5">
        <header className="text-center flex flex-col items-center gap-1.5">
          <div className="w-11 h-11 rounded-xl bg-brand-600 text-white flex items-center justify-center font-extrabold text-base">
            JB
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            {OUTLET_NAME} — Java Brothers
          </h1>
          <p className="text-xs text-slate-500 leading-[18px]">
            Laundry kiloan &amp; satuan · {OUTLET_ADDRESS}
          </p>
          <p className="text-xs text-slate-500 leading-[18px]">
            WhatsApp outlet {OUTLET_WA_DISPLAY} · {OUTLET_HOURS}
          </p>
        </header>

        <article className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500">Nota digital</p>
              <h2 className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                #{trackedOrder.order_code}
              </h2>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <Badge variant={trackedStatusMeta.variant}>{trackedStatusMeta.label}</Badge>
              <Badge variant={trackedOrder.payment.status === 'PAID' ? 'success' : 'warning'}>
                {trackedOrder.payment.status === 'PAID' ? 'Lunas' : 'Belum Lunas'}
              </Badge>
            </div>
          </div>

          {trackedOrder.order_status === 'CANCELLED' ? (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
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
                          : 'bg-white border-[1.5px] border-slate-300'
                      )}
                    >
                      {isCompleted && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                    </div>
                    <span
                      className={cn(
                        'text-[11px] leading-[15px]',
                        isActive
                          ? 'font-bold text-brand-600'
                          : isCompleted
                          ? 'font-medium text-slate-600'
                          : 'font-normal text-slate-400'
                      )}
                    >
                      {stepLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="h-px bg-slate-200" />

          <div className="grid grid-cols-2 gap-y-3.5 gap-x-4 text-sm">
            <div>
              <p className="text-xs text-slate-500">No. Nota</p>
              <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                #{trackedOrder.order_code}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Status Cucian</p>
              <p className="font-semibold text-slate-900 mt-0.5">{trackedStatusMeta.label}</p>
            </div>
            {trackedCreatedInfo && (
              <div>
                <p className="text-xs text-slate-500">Tanggal masuk</p>
                <p className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {trackedCreatedInfo.shortDate} · {trackedCreatedInfo.timeWib}
                </p>
              </div>
            )}
            <div>
              <p className="text-xs text-slate-500">Pembayaran</p>
              <p className="font-semibold text-slate-900 mt-0.5">{trackedPaymentLabel}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Estimasi selesai</p>
              <p className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                {trackedEstimateInfo
                  ? `${trackedEstimateInfo.dateLabel} · ${trackedEstimateInfo.timeLabel
                      .replace('pukul ', '')
                      .replace(' WIB', '')}`
                  : '-'}
              </p>
            </div>
          </div>

          <div className="h-px bg-slate-200" />

          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Rincian</span>
              <span>Jumlah</span>
            </div>

            {trackedOrder.service.weight_kg > 0 &&
              trackedOrder.pricing.kiloan_subtotal > 0 && (
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Kiloan · {trackedServiceTitle}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {trackedOrder.service.laundry_type} ·{' '}
                      {formatWeightId(trackedOrder.service.weight_kg)} kg ×{' '}
                      {formatRupiah(trackedOrder.pricing.price_per_kg)}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 tabular-nums">
                    {formatRupiah(trackedOrder.pricing.kiloan_subtotal)}
                  </p>
                </div>
              )}

            {trackedOrder.pricing.additional_fee > 0 && (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {trackedOrder.service.additional_service_name}
                  </p>
                  <p className="text-xs text-slate-500">Biaya flat per nota</p>
                </div>
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(trackedOrder.pricing.additional_fee)}
                </p>
              </div>
            )}

            {trackedOrder.pricing.satuan_price > 0 && (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Cucian Satuan</p>
                  <p className="text-xs text-slate-500">Sesuai item pada nota</p>
                </div>
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(trackedOrder.pricing.satuan_price)}
                </p>
              </div>
            )}

            <div className="border-t border-dashed border-slate-300 my-1" />

            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>Subtotal</span>
              <span className="tabular-nums">
                {formatRupiah(trackedOrder.pricing.total_price)}
              </span>
            </div>

            <div className="rounded-xl bg-brand-50 px-4 py-3.5 flex items-center justify-between">
              <span className="text-base font-bold text-slate-900">Total</span>
              <span className="text-[28px] font-bold text-slate-900 tabular-nums">
                {formatRupiah(trackedOrder.pricing.total_price)}
              </span>
            </div>

            {trackedOrder.payment.amount_paid > 0 && (
              <div className="space-y-1.5 pt-1 text-sm text-slate-600">
                <div className="flex items-center justify-between">
                  <span>Sudah dibayar</span>
                  <span className="tabular-nums">
                    {formatRupiah(trackedOrder.payment.amount_paid)}
                  </span>
                </div>
                {trackedOrder.payment.amount_due > 0 && (
                  <div className="flex items-center justify-between font-semibold text-amber-700">
                    <span>Sisa tagihan</span>
                    <span className="tabular-nums">
                      {formatRupiah(trackedOrder.payment.amount_due)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </article>

        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <h3 className="text-sm font-bold text-slate-900">Ketentuan pengambilan</h3>
          <ul className="text-xs text-slate-600 space-y-1 list-disc pl-4 leading-[18px]">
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
