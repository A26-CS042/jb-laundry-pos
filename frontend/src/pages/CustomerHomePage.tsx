import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Banknote,
  ClipboardList,
  Clock,
  Lock,
  MapPin,
  MessageCircle,
  ReceiptText,
  Scale,
  Search,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { TariffCatalog } from '../types/pos';
import { DEFAULT_TARIFF_CATALOG, SATUAN_CATALOG } from '../utils/pricing';
import { formatRupiah } from '../utils/format';
import { fetchTariffCatalog } from '../services/posApi';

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

export function CustomerHomePage(): JSX.Element {
  const navigate = useNavigate();
  const { isAuthenticated, orders, openChatWidget } = useApp();

  const [tariffCatalog, setTariffCatalog] = useState<TariffCatalog>(DEFAULT_TARIFF_CATALOG);
  const [receiptQuery, setReceiptQuery] = useState<string>('');
  const [lookupError, setLookupError] = useState<string | null>(null);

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

  const sampleOrderCode = orders[0]?.orderCode ?? 'JBL-241126-014';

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

  const handleTrackOrder = (e: React.FormEvent): void => {
    e.preventDefault();
    const cleaned = receiptQuery.replace(/^#/, '').trim().toUpperCase();
    if (!cleaned) {
      setLookupError('Masukkan kode nota terlebih dahulu.');
      return;
    }

    const match = orders.find((o) => {
      const code = o.orderCode.toUpperCase();
      const id = o.id.toUpperCase();
      return code === cleaned || id === cleaned || code.endsWith(cleaned);
    });

    if (!match) {
      setLookupError(`Nota "${cleaned}" belum ditemukan.`);
      return;
    }

    setLookupError(null);
    navigate(`/nota/${encodeURIComponent(match.orderCode)}`);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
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

          <Link
            to={isAuthenticated ? '/kasir' : '/login'}
            className="h-9 lg:h-11 px-3 lg:px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs lg:text-sm font-semibold inline-flex items-center gap-1.5 lg:gap-2 shrink-0 transition-colors"
          >
            <Lock className="w-3.5 h-3.5 lg:w-4 lg:h-4 text-slate-500" />
            <span>{isAuthenticated ? 'Masuk Kasir' : 'Login Kasir'}</span>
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
                  placeholder={sampleOrderCode}
                  aria-label="Masukkan kode nota"
                  className="flex-1 min-w-0 h-11 rounded-lg border border-slate-300 bg-white px-3.5 font-mono text-[13px] lg:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-600"
                />
                <button
                  type="submit"
                  className="h-11 px-5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shrink-0 transition-colors"
                >
                  Cek
                </button>
              </form>

              {lookupError && (
                <div className="flex items-center justify-between gap-2 text-xs text-rose-600">
                  <span>{lookupError}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptQuery(sampleOrderCode);
                      setLookupError(null);
                    }}
                    className="font-semibold text-brand-600 hover:underline shrink-0"
                  >
                    Coba {sampleOrderCode}
                  </button>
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
        {/* Desktop View: 3 Horizontal Cards */}
        <section className="hidden lg:flex flex-col gap-3.5">
          <h2 className="text-lg font-bold text-slate-900">
            Cara Titip Laundry Antar-Jemput
          </h2>
          <div className="grid grid-cols-3 gap-4">
            {HOW_IT_WORKS_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <article
                  key={step.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-2.5"
                >
                  <div className="w-10 h-10 rounded-[10px] bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{step.title}</h3>
                  <p className="text-[13px] text-slate-600 leading-[19.5px]">
                    {step.description}
                  </p>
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
  );
}

export default CustomerHomePage;
