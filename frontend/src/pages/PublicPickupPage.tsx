import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  CheckCircle2,
  Home,
  MapPin,
  Phone,
  ScanText,
  Sparkles,
  Store,
  User,
} from 'lucide-react';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Stepper } from '../components/ui/stepper';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import {
  ChatPrefillData,
  PickupBagType,
  PickupLocationType,
  PickupQueueItem,
} from '../types/pos';
import {
  formatIndonesianDateInfo,
  generateDraftOrderCode,
  normalizePhone,
  validateIndonesianPhone08,
} from '../utils/format';
import {
  formatChecklistSummary,
  parsePickupNoteLocally,
  PICKUP_BAG_OPTIONS,
  PICKUP_CLOTHING_ITEMS,
  PICKUP_LOCATION_OPTIONS,
} from '../utils/pickupAi';

interface PublicPickupLocationState {
  prefill?: ChatPrefillData;
}

export function PublicPickupPage(): JSX.Element {
  const location = useLocation();
  const routeState = (location.state as PublicPickupLocationState | null) ?? null;
  const chatPrefill = routeState?.prefill;

  const { pickupQueue, addPickupQueueItem, pushToast } = useApp();

  const [customerName, setCustomerName] = useState<string>(
    chatPrefill?.customerName ?? ''
  );
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [locationType, setLocationType] = useState<PickupLocationType>(
    chatPrefill?.locationType ?? 'POS_WISMA_SANI'
  );
  const [customAddress, setCustomAddress] = useState<string>(
    chatPrefill?.locationType === 'RUMAH' ? (chatPrefill.pickupAddress ?? '') : ''
  );
  const [bagType, setBagType] = useState<PickupBagType>('TOTEBAG_JB');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [note, setNote] = useState<string>(chatPrefill?.note ?? '');
  const [phoneError, setPhoneError] = useState<string | undefined>(undefined);
  const [submittedItem, setSubmittedItem] = useState<PickupQueueItem | null>(null);

  const totalPieces = useMemo(
    () =>
      PICKUP_CLOTHING_ITEMS.reduce((sum, item) => sum + (quantities[item.id] ?? 0), 0),
    [quantities]
  );

  const activeBagLabel = useMemo(
    () => PICKUP_BAG_OPTIONS.find((b) => b.value === bagType)?.label ?? 'Totebag JB Laundry',
    [bagType]
  );

  const displayLocation = useMemo(() => {
    if (locationType === 'RUMAH') {
      return customAddress.trim() || 'Alamat Rumah';
    }
    return (
      PICKUP_LOCATION_OPTIONS.find((l) => l.value === locationType)?.label ?? 'Pos Wisma Sani'
    );
  }, [locationType, customAddress]);

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    const trimmedName = customerName.trim();
    const phoneValidationError = validateIndonesianPhone08(customerPhone, 'final');

    if (!trimmedName) {
      if (phoneValidationError) {
        setPhoneError(phoneValidationError);
      }
      document.getElementById('pickup-name')?.focus();
      pushToast(
        'error',
        'Data belum lengkap',
        'Isi nama customer dan nomor WhatsApp terlebih dahulu.'
      );
      return;
    }

    if (phoneValidationError) {
      setPhoneError(phoneValidationError);
      const phoneInput = document.getElementById('pickup-phone');
      phoneInput?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (phoneInput instanceof HTMLInputElement) {
        phoneInput.focus({ preventScroll: true });
      }
      pushToast('error', 'Nomor WhatsApp tidak valid', phoneValidationError);
      return;
    }

    setPhoneError(undefined);
    const now = new Date();
    const dateInfo = formatIndonesianDateInfo(now);
    const orderCode = generateDraftOrderCode(pickupQueue.length + 17, now);
    const pickupLocation =
      locationType === 'RUMAH'
        ? customAddress.trim() || 'Alamat Rumah Pelanggan'
        : displayLocation;

    const { detectedSatuan, aiTags } = parsePickupNoteLocally(note, locationType);

    const checklist = PICKUP_CLOTHING_ITEMS.map((item) => ({
      id: item.id,
      label: item.label,
      quantity: quantities[item.id] ?? 0,
    })).filter((item) => item.quantity > 0);

    const newQueueItem: PickupQueueItem = {
      id: `pickup-${Date.now()}`,
      orderCode,
      receivedTime: dateInfo.timeWib.replace(' WIB', ''),
      customerName: trimmedName,
      customerPhone: normalizePhone(customerPhone),
      locationType,
      pickupLocation,
      bagType,
      bagLabel: activeBagLabel,
      checklist,
      totalPieces,
      detectedSatuan,
      note: note.trim(),
      aiTags,
      status: 'MENUNGGU_JEMPUT',
    };

    addPickupQueueItem(newQueueItem);
    setSubmittedItem(newQueueItem);
    pushToast(
      'success',
      `Permintaan #${orderCode} terkirim`,
      'Pesanan masuk ke Antrean Pick-Up kasir.'
    );
  };

  const renderTopBar = (): JSX.Element => (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
      <div className="max-w-[440px] lg:max-w-[1120px] mx-auto px-4 lg:px-8 h-16 lg:h-[72px] flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2.5 min-w-0 hover:opacity-90 transition-opacity">
          <div className="w-9 h-9 lg:w-10 lg:h-10 rounded-[10px] bg-brand-600 text-white flex items-center justify-center font-extrabold text-xs lg:text-sm shrink-0">
            JB
          </div>
          <span className="text-[13px] font-semibold text-slate-600 truncate">
            JB Laundry · Java Brothers
          </span>
        </Link>

        <div className="flex items-center gap-3 shrink-0">
          <span className="bg-brand-50 text-brand-600 text-xs font-semibold px-3 py-1.5 rounded-full whitespace-nowrap">
            Tidak perlu login
          </span>
        </div>
      </div>
    </header>
  );

  if (submittedItem) {
    const checklistText = formatChecklistSummary(submittedItem.checklist);
    return (
      <div className="min-h-screen bg-slate-50">
        {renderTopBar()}
        <main className="max-w-[480px] mx-auto px-4 py-8 lg:py-12">
          <section className="bg-white border border-slate-200 rounded-2xl p-6 text-center flex flex-col items-center gap-3.5 shadow-xs">
            <div className="w-12 h-12 rounded-full bg-green-100 text-green-700 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Permintaan Pick-Up Diterima!</h1>
            <p className="text-sm text-slate-600">
              Cucian atas nama <span className="font-semibold">{submittedItem.customerName}</span>{' '}
              sudah masuk ke antrean kasir.
            </p>
            <div className="w-full rounded-xl bg-brand-50 border border-brand-100 py-3 px-4">
              <p className="text-xs text-brand-700 font-medium">Nomor Antrean / Nota Sementara</p>
              <p className="text-lg font-bold text-brand-900 tabular-nums mt-0.5">
                #{submittedItem.orderCode}
              </p>
            </div>
            <div className="w-full rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-left text-xs text-slate-600 space-y-1.5">
              <div className="flex justify-between gap-2">
                <span>Lokasi jemput</span>
                <span className="font-semibold text-slate-900">{submittedItem.pickupLocation}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Wadah cucian</span>
                <span className="font-semibold text-slate-900">{submittedItem.bagLabel}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Total potong</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {submittedItem.totalPieces} ptg
                </span>
              </div>
              {checklistText && (
                <p className="pt-1 border-t border-slate-200 text-slate-700">{checklistText}</p>
              )}
            </div>
            <p className="text-xs text-slate-500 leading-[18px]">
              Harga final dan nota digital akan dikirim otomatis ke WhatsApp (
              {submittedItem.customerPhone}) setelah ditimbang di outlet.
            </p>
            <div className="w-full flex flex-col gap-2 pt-2">
              <Link
                to="/"
                className="w-full h-11 rounded-lg bg-brand-600 text-white font-semibold text-sm flex items-center justify-center hover:bg-brand-800 transition-colors"
              >
                Kembali ke Halaman Utama
              </Link>
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  setSubmittedItem(null);
                  setQuantities({});
                  setNote('');
                  setPhoneError(undefined);
                }}
                className="w-full"
              >
                Buat Permintaan Pick-Up Baru
              </Button>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 lg:bg-white">
      {renderTopBar()}

      <main className="max-w-[440px] lg:max-w-[1120px] mx-auto px-4 lg:px-8 pt-6 lg:pt-10 pb-28 lg:pb-24 flex flex-col gap-5 lg:gap-7">
        {/* Heading Halaman */}
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl lg:text-[30px] font-bold text-slate-900 leading-tight">
            Form Titip &amp; Pick-Up Laundry
          </h1>
          <p className="text-sm lg:text-[15px] text-slate-600 leading-[21px]">
            Khusus pelanggan antar-jemput (Pos Wisma Sani / Rumah). Tidak perlu login.
          </p>
        </div>

        {/* Banner Prefill dari Asisten Chat */}
        {chatPrefill && chatPrefill.tags.length > 0 && (
          <div className="rounded-xl bg-brand-50 border border-brand-100 px-4 py-3 flex flex-wrap items-center gap-2 text-xs text-brand-800">
            <Sparkles className="w-4 h-4 text-brand-600 shrink-0" />
            <span className="font-semibold">Terisi otomatis dari Asisten Chat:</span>
            {chatPrefill.tags.map((tag, i) => (
              <span
                key={`${tag}-${i}`}
                className="bg-white border border-brand-200 text-brand-800 font-medium px-2 py-0.5 rounded-md"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Grid 2 Kolom (Web 1440: 704px Form + 384px Sticky Summary, Mobile: Stacked) */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_384px] gap-4 lg:gap-8 items-start">
          <form
            id="public-pickup-form"
            onSubmit={handleSubmit}
            className="flex flex-col gap-4 min-w-0"
          >
            {/* Card 1: Data Pelanggan & Penyerahan */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3.5">
              <h2 className="text-base font-semibold text-slate-900 leading-[22.4px]">
                Data Pelanggan &amp; Penyerahan
              </h2>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 lg:gap-4">
                <div>
                  <label
                    htmlFor="pickup-name"
                    className="text-[13px] font-semibold text-slate-600 block mb-1.5"
                  >
                    Nama customer
                  </label>
                  <Input
                    id="pickup-name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="cth. Budi Santoso"
                    autoComplete="name"
                    leadingIcon={<User className="w-4 h-4" />}
                  />
                </div>

                <div>
                  <label
                    htmlFor="pickup-phone"
                    className="text-[13px] font-semibold text-slate-600 block mb-1.5"
                  >
                    No. WhatsApp
                  </label>
                  <Input
                    id="pickup-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={customerPhone}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomerPhone(val);
                      setPhoneError(validateIndonesianPhone08(val, 'live'));
                    }}
                    onBlur={() => {
                      if (!customerPhone.trim()) return;
                      setPhoneError(validateIndonesianPhone08(customerPhone, 'final'));
                    }}
                    placeholder="0812-0000-0001"
                    leadingIcon={<Phone className="w-4 h-4" />}
                    helperText="Wajib diawali 08 (contoh: 0812-3456-7890)."
                    error={phoneError}
                  />
                </div>
              </div>

              <div>
                <span className="text-[13px] font-semibold text-slate-600 block mb-2">
                  Lokasi / titik jemput
                </span>
                <div className="flex flex-wrap gap-2">
                  {PICKUP_LOCATION_OPTIONS.map((opt) => {
                    const active = locationType === opt.value;
                    const Icon =
                      opt.value === 'POS_WISMA_SANI'
                        ? MapPin
                        : opt.value === 'OUTLET'
                        ? Store
                        : Home;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setLocationType(opt.value)}
                        className={cn(
                          'h-10 lg:h-11 px-3.5 rounded-full border text-[13px] lg:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors',
                          active
                            ? 'bg-brand-600 border-brand-600 text-white'
                            : 'bg-white border-slate-300 text-slate-600 font-medium hover:bg-slate-50'
                        )}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
                {locationType === 'RUMAH' && (
                  <Input
                    value={customAddress}
                    onChange={(e) => setCustomAddress(e.target.value)}
                    placeholder="Masukkan alamat lengkap / patokan rumah..."
                    className="mt-2.5"
                  />
                )}
              </div>
            </section>

            {/* Card 2: Jenis Totebag */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 leading-[22.4px]">
                  Jenis Totebag
                </h2>
                <p className="text-[13px] text-slate-600">Wadah cucian yang diserahkan.</p>
              </div>
              <div className="grid grid-cols-2 gap-2.5 lg:gap-3">
                {PICKUP_BAG_OPTIONS.map((opt) => {
                  const active = bagType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setBagType(opt.value)}
                      className={cn(
                        'min-h-[52px] rounded-lg px-3.5 py-2.5 text-left flex items-center gap-2.5 transition-all',
                        active
                          ? 'bg-brand-50 border-2 border-brand-600 text-slate-900 font-semibold'
                          : 'bg-white border border-slate-300 text-slate-900 font-normal hover:bg-slate-50'
                      )}
                    >
                      <span
                        className={cn(
                          'w-[18px] h-[18px] rounded-full shrink-0 bg-white',
                          active
                            ? 'border-[5px] border-brand-600'
                            : 'border-2 border-slate-300'
                        )}
                      />
                      <span className="text-[13px] lg:text-sm leading-snug">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Card 3: Checklist Isi Pakaian (2 kolom mobile, 4 kolom desktop) */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 leading-[22.4px]">
                    Checklist Isi Pakaian
                  </h2>
                  <p className="text-[13px] text-slate-600">Hitung per potong (ptg).</p>
                </div>
                <Badge variant="neutral" className="tabular-nums">
                  {totalPieces} ptg
                </Badge>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-x-3.5 lg:gap-y-3">
                {PICKUP_CLOTHING_ITEMS.map((item) => {
                  const qty = quantities[item.id] ?? 0;
                  return (
                    <div key={item.id} className="flex flex-col gap-1.5">
                      <span className="text-xs text-slate-500">
                        <span className="text-sm font-semibold text-slate-900">
                          {item.label}
                        </span>{' '}
                        · ptg
                      </span>
                      <Stepper
                        value={qty}
                        itemLabel={item.label}
                        className="w-full h-11"
                        onChange={(next) =>
                          setQuantities((prev) => ({ ...prev, [item.id]: Math.max(0, next) }))
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Card 4: Lainnya / Catatan Khusus */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 leading-[22.4px]">
                  Lainnya / Catatan Khusus
                </h2>
                <p className="text-[13px] text-slate-600">
                  Item satuan (sprei, bed cover) atau permintaan khusus.
                </p>
              </div>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="cth. Ada 1 sprei, baju putih tolong dipisah ya..."
                className="w-full min-h-[76px] rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-[15px] text-slate-900 leading-6 focus:outline-none focus:border-brand-600"
              />
              <div className="rounded-lg bg-sky-100 px-3 py-2 flex items-center gap-2 text-xs font-semibold text-sky-700">
                <ScanText className="w-4 h-4 shrink-0" />
                <span>Catatan khusus otomatis dibaca untuk perhatian kasir</span>
              </div>
            </section>
          </form>

          {/* Kolom Kanan Web: Ringkasan Pick-Up (Sticky) */}
          <aside className="hidden lg:block lg:sticky lg:top-24">
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">Ringkasan Pick-Up</h2>
                <Badge variant="neutral" className="tabular-nums">
                  {totalPieces} ptg
                </Badge>
              </div>

              <div className="flex flex-col gap-2.5 text-[13px]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">Pelanggan</span>
                  <span className="font-semibold text-slate-900 text-right truncate">
                    {customerName.trim() || 'Belum diisi'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">No. WhatsApp</span>
                  <span className="font-semibold text-slate-900 text-right tabular-nums truncate">
                    {customerPhone.trim() || 'Belum diisi'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">Lokasi jemput</span>
                  <span className="font-semibold text-slate-900 text-right truncate">
                    {displayLocation}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">Jenis totebag</span>
                  <span className="font-semibold text-slate-900 text-right truncate">
                    {activeBagLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">Catatan khusus</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {note.trim() ? '1 catatan' : 'Tidak ada'}
                  </span>
                </div>
              </div>

              <div className="h-px bg-slate-200 w-full" />

              <div className="flex items-end justify-between gap-3">
                <span className="text-[13px] text-slate-500">Total</span>
                <span className="text-2xl font-bold text-slate-900 tabular-nums">
                  {totalPieces} potong
                </span>
              </div>

              <Button
                type="submit"
                form="public-pickup-form"
                variant="primary"
                size="lg"
                className="w-full h-[52px] text-base"
              >
                Kirim Permintaan Pick-Up
              </Button>

              <p className="text-xs text-slate-500 leading-[18px]">
                Kasir akan mengonfirmasi dan menimbang cucian di outlet. Harga final setelah
                ditimbang.
              </p>
            </div>
          </aside>
        </div>
      </main>

      {/* Sticky Bottom Bar Mobile */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-slate-200 px-4 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)]">
        <div className="max-w-[440px] mx-auto flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500">Total</p>
            <p className="text-base font-bold text-slate-900 tabular-nums">
              {totalPieces} potong
            </p>
          </div>
          <Button
            type="submit"
            form="public-pickup-form"
            variant="primary"
            size="lg"
            className="flex-1"
          >
            Kirim Permintaan Pick-Up
          </Button>
        </div>
      </div>
    </div>
  );
}

export default PublicPickupPage;
