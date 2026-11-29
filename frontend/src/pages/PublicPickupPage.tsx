import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Home,
  MapPin,
  Phone,
  ScanText,
  Store,
  User,
} from 'lucide-react';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Stepper } from '../components/ui/stepper';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { PickupBagType, PickupLocationType, PickupQueueItem } from '../types/pos';
import { formatIndonesianDateInfo, generateDraftOrderCode } from '../utils/format';
import {
  parsePickupNoteLocally,
  PICKUP_BAG_OPTIONS,
  PICKUP_CLOTHING_ITEMS,
  PICKUP_LOCATION_OPTIONS,
} from '../utils/pickupAi';

export function PublicPickupPage(): JSX.Element {
  const { pickupQueue, addPickupQueueItem, pushToast } = useApp();

  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [locationType, setLocationType] = useState<PickupLocationType>('POS_WISMA_SANI');
  const [customAddress, setCustomAddress] = useState<string>('');
  const [bagType, setBagType] = useState<PickupBagType>('TOTEBAG_JB');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [note, setNote] = useState<string>('');
  const [submittedItem, setSubmittedItem] = useState<PickupQueueItem | null>(null);

  const totalPieces = useMemo(
    () =>
      PICKUP_CLOTHING_ITEMS.reduce((sum, item) => sum + (quantities[item.id] ?? 0), 0),
    [quantities]
  );

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!customerName.trim() || !customerPhone.trim()) {
      pushToast('error', 'Data belum lengkap', 'Isi nama customer dan nomor WhatsApp terlebih dahulu.');
      return;
    }

    const now = new Date();
    const dateInfo = formatIndonesianDateInfo(now);
    const orderCode = generateDraftOrderCode(pickupQueue.length + 17, now);
    const bagLabel =
      PICKUP_BAG_OPTIONS.find((b) => b.value === bagType)?.label ?? 'Totebag JB Laundry';
    const pickupLocation =
      locationType === 'RUMAH'
        ? customAddress.trim() || 'Alamat Rumah Pelanggan'
        : PICKUP_LOCATION_OPTIONS.find((l) => l.value === locationType)?.label ?? 'Pos Wisma Sani';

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
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      locationType,
      pickupLocation,
      bagType,
      bagLabel,
      checklist,
      totalPieces,
      detectedSatuan,
      note: note.trim(),
      aiTags,
      status: locationType === 'POS_WISMA_SANI' ? 'MENUNGGU_TIMBANG' : 'MENUNGGU_JEMPUT',
    };

    addPickupQueueItem(newQueueItem);
    setSubmittedItem(newQueueItem);
    pushToast('success', `Permintaan #${orderCode} terkirim`, 'Pesanan masuk ke Antrean Pick-Up kasir.');
  };

  if (submittedItem) {
    return (
      <div className="min-h-screen bg-slate-50 py-8 px-4">
        <div className="max-w-[440px] mx-auto flex flex-col gap-5">
          <header className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center font-extrabold text-sm">
              JB
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">JB Laundry · Java Brothers</p>
              <p className="text-xs text-slate-500">Form Titip &amp; Pick-Up Pelanggan</p>
            </div>
          </header>

          <section className="bg-white border border-slate-200 rounded-2xl p-6 text-center flex flex-col items-center gap-3 shadow-xs">
            <div className="w-12 h-12 rounded-full bg-green-100 text-green-700 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Permintaan Pick-Up Diterima!</h1>
            <p className="text-sm text-slate-600">
              Cucian atas nama <span className="font-semibold">{submittedItem.customerName}</span> sudah masuk ke antrean kasir.
            </p>
            <div className="w-full rounded-xl bg-brand-50 border border-brand-100 py-3 px-4 mt-1">
              <p className="text-xs text-brand-700 font-medium">Nomor Antrean / Nota Sementara</p>
              <p className="text-lg font-bold text-brand-900 tabular-nums mt-0.5">
                #{submittedItem.orderCode}
              </p>
            </div>
            <p className="text-xs text-slate-500 leading-[18px]">
              Harga final dan nota digital akan dikirim otomatis ke WhatsApp ({submittedItem.customerPhone}) setelah ditimbang di outlet.
            </p>
            <div className="w-full flex flex-col gap-2 pt-2">
              <Link
                to="/antrean-pickup"
                className="w-full h-11 rounded-lg bg-brand-600 text-white font-semibold text-sm flex items-center justify-center hover:bg-brand-800"
              >
                Lihat di Antrean Pick-Up Kasir
              </Link>
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  setSubmittedItem(null);
                  setQuantities({});
                  setNote('');
                }}
                className="w-full"
              >
                Buat Permintaan Pick-Up Baru
              </Button>
            </div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      <div className="max-w-[440px] mx-auto px-4 pt-6 flex flex-col gap-4">
        {/* Header Outlet */}
        <header className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-brand-600 text-white flex items-center justify-center font-extrabold text-xs">
                JB
              </div>
              <span className="text-sm font-semibold text-slate-700">JB Laundry · Java Brothers</span>
            </div>
            <Link to="/antrean-pickup" className="text-xs font-semibold text-brand-600 hover:underline">
              Mode Kasir
            </Link>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 leading-tight mt-1">
            Form Titip &amp; Pick-Up Laundry
          </h1>
          <p className="text-sm text-slate-600 leading-[20px]">
            Khusus pelanggan antar-jemput (Pos Wisma Sani / Rumah). Tidak perlu login.
          </p>
        </header>

        <form id="public-pickup-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Card 1: Data Pelanggan & Penyerahan */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3.5">
            <h2 className="text-base font-semibold text-slate-900">
              Data Pelanggan &amp; Penyerahan
            </h2>

            <div>
              <label htmlFor="pickup-name" className="text-[13px] font-semibold text-slate-600 block mb-1.5">
                Nama customer
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  id="pickup-name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="cth. Budi Santoso"
                  className="pl-10"
                />
              </div>
            </div>

            <div>
              <label htmlFor="pickup-phone" className="text-[13px] font-semibold text-slate-600 block mb-1.5">
                No. WhatsApp
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  id="pickup-phone"
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="0812-0000-0001"
                  className="pl-10"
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
                        'h-9 px-3.5 rounded-full border text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors',
                        active
                          ? 'bg-brand-600 border-brand-600 text-white'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      <Icon className="w-3.5 h-3.5" />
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
              <h2 className="text-base font-semibold text-slate-900">Jenis Totebag</h2>
              <p className="text-xs text-slate-500">Wadah cucian yang diserahkan.</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {PICKUP_BAG_OPTIONS.map((opt) => {
                const active = bagType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setBagType(opt.value)}
                    className={cn(
                      'rounded-xl border px-3 py-3 text-left flex items-center gap-2.5 transition-all',
                      active
                        ? 'bg-brand-50 border-brand-600 text-slate-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    )}
                  >
                    <span
                      className={cn(
                        'w-4 h-4 rounded-full border flex items-center justify-center shrink-0',
                        active ? 'border-brand-600 bg-brand-600' : 'border-slate-300'
                      )}
                    >
                      {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                    <span className="text-xs leading-snug">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Card 3: Checklist Isi Pakaian */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Checklist Isi Pakaian</h2>
                <p className="text-xs text-slate-500">Hitung per potong (ptg).</p>
              </div>
              <Badge variant="neutral" className="tabular-nums">
                {totalPieces} ptg
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {PICKUP_CLOTHING_ITEMS.map((item) => {
                const qty = quantities[item.id] ?? 0;
                return (
                  <div key={item.id} className="flex flex-col gap-1.5">
                    <span className="text-xs text-slate-700">
                      <span className="font-semibold text-slate-900">{item.label}</span> · ptg
                    </span>
                    <Stepper
                      value={qty}
                      itemLabel={item.label}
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
              <h2 className="text-base font-semibold text-slate-900">
                Lainnya / Catatan Khusus
              </h2>
              <p className="text-xs text-slate-500">
                Item satuan (sprei, bed cover) atau permintaan khusus.
              </p>
            </div>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="cth. Ada 1 sprei, baju putih tolong dipisah ya..."
              className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:outline-none focus:border-brand-600"
            />
            <div className="rounded-lg bg-brand-50 border border-brand-100 px-3 py-2 flex items-center gap-2 text-xs text-brand-800">
              <ScanText className="w-4 h-4 text-brand-600 shrink-0" />
              <span>Catatan khusus otomatis dibaca untuk perhatian kasir</span>
            </div>
          </section>
        </form>
      </div>

      {/* Sticky Bottom Bar */}
      <div className="fixed bottom-0 inset-x-0 z-20 bg-white border-t border-slate-200 px-4 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)]">
        <div className="max-w-[440px] mx-auto flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500">Total</p>
            <p className="text-base font-bold text-slate-900 tabular-nums">
              {totalPieces} potong
            </p>
          </div>
          <Button type="submit" form="public-pickup-form" variant="primary" size="lg" className="flex-1">
            Kirim Permintaan Pick-Up
          </Button>
        </div>
      </div>
    </div>
  );
}

export default PublicPickupPage;
