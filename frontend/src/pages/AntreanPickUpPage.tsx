import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bed,
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Scale,
  Send,
  Shirt,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { PickupOpsTabs } from '../components/pos/PickupOpsHeader';
import { PickupQrModal } from '../components/pos/PickupQrModal';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import {
  AdditionalService,
  PickupQueueItem,
  SelectedSatuanItem,
  SpeedPackage,
  TariffCatalog,
} from '../types/pos';
import {
  formatCompletionEstimate,
  formatIndonesianDateInfo,
  formatRupiah,
  formatWeightId,
  MAX_LAUNDRY_WEIGHT_KG,
  normalizePhone,
  parseWeightInput,
  toWhatsAppLink,
  validateLaundryWeight,
} from '../utils/format';
import { formatChecklistSummary } from '../utils/pickupAi';
import {
  calculatePosPrice,
  DEFAULT_TARIFF_CATALOG,
  SATUAN_CATALOG,
} from '../utils/pricing';
import { createOrder, fetchTariffCatalog } from '../services/posApi';

type AdditionalOption = 'TIDAK_ADA' | 'SETRIKA' | 'TREATMENT';

interface ReadyNoticeState {
  orderId: string;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  totalPrice: number;
  estimateDateLabel: string;
  estimateTimeLabel: string;
  waText: string;
}

export function AntreanPickUpPage(): JSX.Element {
  const {
    user,
    pickupQueue,
    aiInbox,
    updatePickupStatus,
    completePickupItem,
    addOrder,
    pushToast,
  } = useApp();

  const [tariffCatalog, setTariffCatalog] = useState<TariffCatalog>(DEFAULT_TARIFF_CATALOG);
  const [selectedId, setSelectedId] = useState<string>(() => pickupQueue[0]?.id ?? '');
  const [weightInput, setWeightInput] = useState<string>('');
  const [weightError, setWeightError] = useState<string | undefined>(undefined);
  const [speedPackage, setSpeedPackage] = useState<SpeedPackage>('REGULER');
  const [additionalOption, setAdditionalOption] = useState<AdditionalOption>('TIDAK_ADA');
  const [satuanDraft, setSatuanDraft] = useState<
    Array<{ itemId: string; name: string; price: number; quantity: number }>
  >([]);
  const [pickerItemId, setPickerItemId] = useState<string>(SATUAN_CATALOG[0].id);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [qrOpen, setQrOpen] = useState<boolean>(false);
  const [readyNotice, setReadyNotice] = useState<ReadyNoticeState | null>(null);

  const now = useMemo(() => new Date(), []);
  const dateInfo = useMemo(() => formatIndonesianDateInfo(now), [now]);

  useEffect(() => {
    let active = true;
    fetchTariffCatalog().then((cat) => {
      if (active) setTariffCatalog(cat);
    });
    return () => {
      active = false;
    };
  }, []);

  const selectedItem: PickupQueueItem | null = useMemo(() => {
    if (pickupQueue.length === 0) return null;
    return pickupQueue.find((q) => q.id === selectedId) ?? pickupQueue[0];
  }, [pickupQueue, selectedId]);

  useEffect(() => {
    if (!selectedItem) return;
    setSatuanDraft(selectedItem.detectedSatuan);
    setWeightInput('');
    setWeightError(undefined);
    setSpeedPackage('REGULER');
    const hasStain = selectedItem.aiTags.some((t) =>
      /noda/i.test(t.label)
    );
    setAdditionalOption(hasStain ? 'TREATMENT' : 'TIDAK_ADA');
  }, [selectedItem?.id]);

  const handleSelectCard = (item: PickupQueueItem): void => {
    setSelectedId(item.id);
    const panel = document.getElementById('panel-konfirmasi-timbang');
    if (panel && window.innerWidth < 1024) {
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleTogglePickupStatus = (item: PickupQueueItem): void => {
    if (item.status === 'MENUNGGU_JEMPUT') {
      updatePickupStatus(item.id, 'MENUNGGU_TIMBANG');
      pushToast(
        'success',
        'Pesanan sudah dijemput',
        `${item.customerName} (${item.orderCode}) berstatus Menunggu Timbang.`
      );
    } else {
      updatePickupStatus(item.id, 'MENUNGGU_JEMPUT');
      pushToast(
        'info',
        'Status jemput dibatalkan',
        `${item.customerName} (${item.orderCode}) dikembalikan ke Menunggu Jemput.`
      );
    }
  };

  const parsedWeight = useMemo(() => parseWeightInput(weightInput), [weightInput]);
  const isWeightOverLimit = useMemo(() => {
    const rawNormalized = weightInput.trim().replace(/\s+/g, '').replace(',', '.');
    const numericCandidate = /^\d+\.$/.test(rawNormalized)
      ? rawNormalized.slice(0, -1)
      : rawNormalized;
    if (!/^\d+(\.\d+)?$/.test(numericCandidate)) return false;
    const rawNumeric = Number(numericCandidate);
    return !Number.isFinite(rawNumeric) || rawNumeric > MAX_LAUNDRY_WEIGHT_KG;
  }, [weightInput]);

  const validWeightKg =
    !isWeightOverLimit &&
    Number.isFinite(parsedWeight) &&
    parsedWeight > 0 &&
    parsedWeight <= MAX_LAUNDRY_WEIGHT_KG
      ? parsedWeight
      : 0;

  const handleWeightInputChange = (raw: string): void => {
    setWeightInput(raw);
    setWeightError(validateLaundryWeight(raw, 'live'));
  };

  const handleWeightBlur = (): void => {
    if (!weightInput.trim()) return;
    const err = validateLaundryWeight(weightInput, 'final');
    setWeightError(err);
    if (!err) {
      const rounded = parseWeightInput(weightInput);
      if (Number.isFinite(rounded) && rounded > 0) {
        setWeightInput(formatWeightId(rounded));
      }
    }
  };

  const focusWeightInput = (): void => {
    const el = document.getElementById('pickup-weight-input');
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (el instanceof HTMLInputElement) {
      el.focus({ preventScroll: true });
    }
  };

  const selectedSatuanEntries: SelectedSatuanItem[] = useMemo(
    () =>
      satuanDraft.map((s) => ({
        item: { id: s.itemId, name: s.name, price: s.price },
        quantity: s.quantity,
        subtotal: s.price * s.quantity,
      })),
    [satuanDraft]
  );

  const washMode = additionalOption === 'SETRIKA' ? 'IRON_ONLY' : 'COMPLETE';
  const hasTreatment = additionalOption === 'TREATMENT';

  const pricing = useMemo(
    () =>
      calculatePosPrice({
        serviceTab: validWeightKg > 0 || selectedSatuanEntries.length === 0 ? 'KILOAN' : 'SATUAN',
        washMode,
        speedPackage,
        weightKg: validWeightKg,
        selectedSatuan: selectedSatuanEntries,
        catalog: tariffCatalog,
        hasTreatment,
        applyRounding: true,
      }),
    [validWeightKg, selectedSatuanEntries, washMode, speedPackage, tariffCatalog, hasTreatment]
  );

  const handleAddSatuanItem = (): void => {
    const found = SATUAN_CATALOG.find((item) => item.id === pickerItemId);
    if (!found) return;
    if (!weightInput.trim()) {
      setWeightError(undefined);
    }
    setSatuanDraft((prev) => {
      const existing = prev.find((p) => p.itemId === found.id);
      if (existing) {
        return prev.map((p) =>
          p.itemId === found.id ? { ...p, quantity: p.quantity + 1 } : p
        );
      }
      return [...prev, { itemId: found.id, name: found.name, price: found.price, quantity: 1 }];
    });
  };

  const handleRemoveSatuanItem = (itemId: string): void => {
    setSatuanDraft((prev) => prev.filter((p) => p.itemId !== itemId));
  };

  const handleSaveAndSendNota = async (): Promise<void> => {
    if (!selectedItem || isSaving) return;

    if (weightInput.trim()) {
      const err = validateLaundryWeight(weightInput, 'final');
      if (err) {
        setWeightError(err);
        focusWeightInput();
        pushToast('error', 'Berat tidak valid', err);
        return;
      }
    } else if (selectedSatuanEntries.length === 0) {
      const err = validateLaundryWeight(weightInput, 'final');
      setWeightError(err);
      focusWeightInput();
      pushToast(
        'error',
        'Berat belum diisi',
        'Masukkan berat hasil timbang (kg) atau item satuan sebelum menerbitkan nota.'
      );
      return;
    }

    setWeightError(undefined);

    setIsSaving(true);
    const est = formatCompletionEstimate(now, pricing.durationHours);
    const clothingType =
      validWeightKg > 0 && selectedSatuanEntries.length > 0
        ? 'BIASA_SATUAN'
        : validWeightKg > 0
        ? 'BIASA'
        : 'SATUAN';

    const laundryType = washMode === 'IRON_ONLY' ? 'KHUSUS' : speedPackage;
    let additionalService: AdditionalService = 'TIDAK_ADA';
    if (washMode === 'IRON_ONLY') {
      additionalService =
        speedPackage === 'EXPRESS'
          ? 'SETRIKA_EXPRESS'
          : speedPackage === 'KILAT'
          ? 'SETRIKA_KILAT'
          : 'SETRIKA';
    } else if (hasTreatment) {
      additionalService = 'TREATMENT';
    }

    const satuanNote =
      selectedSatuanEntries.length > 0
        ? `[Satuan: ${selectedSatuanEntries.map((s) => `${s.item.name} x${s.quantity}`).join(', ')}]`
        : '';
    const combinedNotes = [selectedItem.note, `Wadah: ${selectedItem.bagLabel}`, satuanNote]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 500);

    let savedId = selectedItem.orderCode;
    let savedCode = selectedItem.orderCode;

    try {
      const res = await createOrder({
        customer_name: selectedItem.customerName,
        customer_phone: normalizePhone(selectedItem.customerPhone),
        pickup_address: selectedItem.pickupLocation,
        order_source: 'WHATSAPP',
        clothing_type: clothingType,
        laundry_type: laundryType,
        additional_service: additionalService,
        weight_kg: clothingType === 'SATUAN' ? 0 : validWeightKg,
        satuan_price: pricing.combinedSatuanPrice,
        notes: combinedNotes || null,
      });
      savedId = res.data.id;
      savedCode = res.data.order_code;
    } catch {
      // Tetap lanjut menyimpan lokal agar kasir bisa bekerja saat offline
    }

    const satuanSummary = selectedSatuanEntries
      .map((s) => `${s.item.name} ×${s.quantity}`)
      .join(', ');
    const pkgLabel =
      speedPackage === 'EXPRESS'
        ? 'Express (24 jam)'
        : speedPackage === 'KILAT'
        ? 'Kilat (12 jam)'
        : 'Reguler (3 hari)';

    const serviceSummary =
      validWeightKg > 0
        ? `${pkgLabel.split(' ')[0]} · ${formatWeightId(validWeightKg)} kg${
            hasTreatment ? ' + Treatment' : ''
          }${satuanSummary ? ` + ${satuanSummary}` : ''}`
        : `Satuan · ${satuanSummary}`;

    addOrder({
      id: savedId,
      orderCode: savedCode,
      customerName: selectedItem.customerName,
      customerPhone: normalizePhone(selectedItem.customerPhone),
      pickupAddress: selectedItem.pickupLocation,
      orderSource: 'WHATSAPP',
      serviceSummary,
      serviceTab: clothingType === 'SATUAN' ? 'SATUAN' : 'KILOAN',
      washModeLabel: washMode === 'IRON_ONLY' ? 'Setrika Saja' : 'Cuci + Setrika Lengkap',
      packageLabel: pkgLabel,
      weightKg: validWeightKg,
      pricePerKg: pricing.pricePerKg,
      rawKiloanPrice: pricing.rawKiloanPrice,
      additionalFee: pricing.additionalFee,
      selectedSatuan: selectedSatuanEntries,
      subtotalRaw: pricing.subtotalRaw,
      roundingDelta: pricing.roundingDelta,
      totalPrice: pricing.totalPrice,
      paymentStatus: 'UNPAID',
      paymentMethod: null,
      cashReceived: 0,
      changeAmount: 0,
      status: 'RECEIVED',
      createdAtLabel: `${dateInfo.shortDate} · ${dateInfo.timeWib.replace(' WIB', '')}`,
      estimateDateLabel: est.dateLabel,
      estimateTimeLabel: est.timeLabel,
      estimateShortLabel: `${est.dateLabel.split(', ')[1] || est.dateLabel} · ${est.timeLabel
        .replace('pukul ', '')
        .replace(' WIB', '')}`,
      cashierName: user.name,
      notes: selectedItem.note,
    });

    const receiptUrl = `${window.location.origin}/nota/${encodeURIComponent(savedId)}`;
    const waText =
      `*JB LAUNDRY — Java Brothers*\n` +
      `Nota Pick-Up: *#${savedCode}*\n` +
      `Pelanggan: ${selectedItem.customerName}\n` +
      `--------------------------------\n` +
      (validWeightKg > 0
        ? `- Kiloan (${washMode === 'IRON_ONLY' ? 'Setrika Saja' : 'Cuci Komplit'} ${pkgLabel.split(' ')[0]}): ${formatWeightId(
            validWeightKg
          )} kg x ${formatRupiah(pricing.pricePerKg)} = ${formatRupiah(pricing.rawKiloanPrice)}\n`
        : '') +
      selectedSatuanEntries
        .map(
          (s) =>
            `- ${s.item.name} x${s.quantity} = ${formatRupiah(s.subtotal)}\n`
        )
        .join('') +
      (pricing.additionalFee > 0
        ? `- Treatment Noda / Khusus = ${formatRupiah(pricing.additionalFee)}\n`
        : '') +
      (pricing.roundingDelta !== 0
        ? `Pembulatan tunai: ${formatRupiah(pricing.roundingDelta)}\n`
        : '') +
      `*Total Tagihan: ${formatRupiah(pricing.totalPrice)}*\n` +
      `Status: *DITERIMA* (Belum Lunas)\n` +
      `Estimasi Selesai: ${est.dateLabel}, ${est.timeLabel}\n` +
      `Nota Digital: ${receiptUrl}\n` +
      `--------------------------------\n` +
      `Terima kasih telah mempercayakan cucian Anda di JB Laundry!`;

    completePickupItem(selectedItem.id);
    setIsSaving(false);
    setReadyNotice({
      orderId: savedId,
      orderCode: savedCode,
      customerName: selectedItem.customerName,
      customerPhone: selectedItem.customerPhone,
      totalPrice: pricing.totalPrice,
      estimateDateLabel: est.dateLabel,
      estimateTimeLabel: est.timeLabel,
      waText,
    });
    pushToast(
      'success',
      `Nota #${savedCode} diterbitkan`,
      `Total ${formatRupiah(pricing.totalPrice)} siap dikirim ke WhatsApp pelanggan.`
    );
  };

  return (
    <AppShell
      pageTitle="Antrean Pick-Up & Order Masuk"
      pageSubtitle={`${dateInfo.headerDate} · pesanan dari form pick-up & chat WhatsApp`}
      headerRight={
        <Button variant="primary" size="md" onClick={() => setQrOpen(true)}>
          <QrCode className="w-4 h-4" />
          <span>Bagikan Link / QR Form Pick-Up</span>
        </Button>
      }
      mobileHeaderRight={
        <button
          type="button"
          onClick={() => setQrOpen(true)}
          aria-label="Bagikan Link atau QR Form Pick-Up"
          className="w-9 h-9 rounded-lg bg-brand-600 text-white flex items-center justify-center shrink-0"
        >
          <QrCode className="w-4 h-4" />
        </button>
      }
    >
      <PickupOpsTabs pickupCount={pickupQueue.length} aiInboxCount={aiInbox.length} />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_440px] gap-5 lg:gap-6 items-start">
        {/* Kolom Kiri: Daftar Antrean Pick-Up */}
        <section aria-label="Daftar antrean pick-up" className="flex flex-col gap-3 min-w-0">
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() =>
                pushToast('info', 'Antrean diperbarui', `${pickupQueue.length} permintaan aktif.`)
              }
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:underline shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Muat ulang</span>
            </button>
          </div>

          {pickupQueue.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center flex flex-col items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-brand-50 text-brand-600 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-base font-semibold text-slate-900">
                  Semua antrean pick-up sudah ditimbang
                </p>
                <p className="text-sm text-slate-500 mt-1">
                  Bagikan link atau QR Form Pick-Up kepada pelanggan agar permintaan baru masuk otomatis.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                <Button variant="primary" size="sm" onClick={() => setQrOpen(true)}>
                  <QrCode className="w-4 h-4" />
                  <span>Bagikan Link / QR Form</span>
                </Button>
                <Link
                  to="/pickup"
                  className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold inline-flex items-center hover:bg-slate-50"
                >
                  Buka Form Pick-Up
                </Link>
              </div>
            </div>
          ) : (
            pickupQueue.map((item) => {
              const isSelected = selectedItem?.id === item.id;
              return (
                <article
                  key={item.id}
                  onClick={() => handleSelectCard(item)}
                  className={cn(
                    'bg-white rounded-xl p-4 flex flex-col gap-2.5 cursor-pointer transition-all',
                    isSelected
                      ? 'border-2 border-brand-600 shadow-xs'
                      : 'border border-slate-200 hover:border-slate-300'
                  )}
                >
                  {/* Header kartu */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 tabular-nums">
                        {item.orderCode} · masuk {item.receivedTime}
                      </p>
                      <h3 className="text-base font-semibold text-slate-900 leading-[22.4px] truncate">
                        {item.customerName}
                      </h3>
                    </div>
                    <Badge
                      variant={item.status === 'MENUNGGU_TIMBANG' ? 'warning' : 'info'}
                      className="shrink-0"
                    >
                      {item.status === 'MENUNGGU_TIMBANG' ? 'Menunggu Timbang' : 'Menunggu Jemput'}
                    </Badge>
                  </div>

                  {/* Lokasi, wadah, jumlah potong */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>{item.pickupLocation}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <ShoppingBag className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>{item.bagLabel}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Shirt className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>{item.totalPieces} ptg</span>
                    </span>
                  </div>

                  {/* Catatan pelanggan */}
                  {item.note && (
                    <p className="text-sm italic text-slate-600 leading-[21px]">
                      “{item.note}”
                    </p>
                  )}

                  {/* Tag AI + Aksi */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      {item.aiTags.map((tag, idx) => (
                        <span
                          key={`${item.id}-tag-${idx}`}
                          className={cn(
                            'inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-xs font-semibold',
                            tag.variant === 'info' && 'bg-sky-100 text-sky-700',
                            tag.variant === 'warning' && 'bg-amber-100 text-amber-800',
                            tag.variant === 'danger' && 'bg-rose-100 text-rose-700'
                          )}
                        >
                          {tag.kind === 'satuan' ? (
                            <Bed className="w-3 h-3" />
                          ) : tag.kind === 'urgent' ? (
                            <Clock className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          <span>{tag.label}</span>
                        </span>
                      ))}
                      {item.aiTags.length > 0 && (
                        <span className="text-xs text-slate-500 pl-0.5">
                          dibaca AI dari catatan
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTogglePickupStatus(item);
                      }}
                      className={cn(
                        'h-9 px-3 rounded-lg border text-[13px] font-semibold inline-flex items-center gap-2 transition-colors ml-auto shrink-0',
                        item.status === 'MENUNGGU_JEMPUT'
                          ? 'bg-brand-50 border-brand-600 text-brand-700 hover:bg-brand-100'
                          : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      )}
                    >
                      {item.status === 'MENUNGGU_JEMPUT' ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Sudah Dijemput</span>
                        </>
                      ) : (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Batalkan Jemput</span>
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </section>

        {/* Kolom Kanan: Panel Konfirmasi & Timbang */}
        <aside
          id="panel-konfirmasi-timbang"
          aria-label="Panel konfirmasi dan timbang"
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3.5 lg:sticky lg:top-[96px]"
        >
          {!selectedItem ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Pilih pesanan di antrean pick-up untuk menimbang dan menerbitkan nota.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500 tabular-nums">{selectedItem.orderCode}</p>
                  <h2 className="text-base font-semibold text-slate-900 leading-[22.4px]">
                    Konfirmasi &amp; Timbang ({selectedItem.customerName})
                  </h2>
                </div>
                <Badge
                  variant={selectedItem.status === 'MENUNGGU_TIMBANG' ? 'warning' : 'info'}
                  className="shrink-0"
                >
                  {selectedItem.status === 'MENUNGGU_TIMBANG'
                    ? 'Menunggu Timbang'
                    : 'Menunggu Jemput'}
                </Badge>
              </div>

              {/* Info pelanggan */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-slate-600">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span>{selectedItem.customerPhone}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{selectedItem.pickupLocation}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5 text-slate-400" />
                  <span>{selectedItem.bagLabel}</span>
                </span>
              </div>

              {/* Checklist pelanggan */}
              <div className="bg-slate-50 rounded-lg px-3 py-2.5 flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500">
                    Checklist pelanggan
                  </span>
                  <Badge variant="neutral" className="tabular-nums">
                    {selectedItem.totalPieces} ptg
                  </Badge>
                </div>
                <p className="text-sm text-slate-900 leading-[22px]">
                  {formatChecklistSummary(selectedItem.checklist) || 'Belum ada checklist item'}
                </p>
              </div>

              {/* Berat & Jenis layanan */}
              <div>
                <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 items-start">
                  <div>
                    <label
                      htmlFor="pickup-weight-input"
                      className="text-[13px] font-semibold text-slate-600 block mb-1.5"
                    >
                      Berat (kg)
                    </label>
                    <div
                      className={cn(
                        'h-11 px-3 rounded-lg border flex items-center gap-2 transition-all',
                        weightError
                          ? 'border-rose-500 bg-rose-50/40 ring-[3px] ring-rose-100 focus-within:border-rose-600 focus-within:ring-rose-200'
                          : 'border-brand-600 bg-white shadow-[0_0_0_3px_#dbeafe]'
                      )}
                    >
                      <Scale
                        className={cn(
                          'w-4 h-4 shrink-0',
                          weightError ? 'text-rose-500' : 'text-brand-600'
                        )}
                      />
                      <input
                        id="pickup-weight-input"
                        type="text"
                        inputMode="decimal"
                        value={weightInput}
                        onChange={(e) => handleWeightInputChange(e.target.value)}
                        onBlur={handleWeightBlur}
                        placeholder="0,0"
                        aria-invalid={Boolean(weightError) || undefined}
                        className="w-full min-w-0 bg-transparent text-[15px] font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none tabular-nums"
                      />
                      <span
                        className={cn(
                          'text-sm font-medium shrink-0 select-none',
                          weightError ? 'text-rose-600' : 'text-slate-500'
                        )}
                      >
                        kg
                      </span>
                    </div>
                  </div>

                  <div>
                    <span className="text-[13px] font-semibold text-slate-600 block mb-1.5">
                      Jenis layanan
                    </span>
                    <div className="bg-slate-100 p-1 rounded-lg grid grid-cols-3 gap-1 h-11">
                      {(
                        [
                          { code: 'REGULER', label: 'Reguler' },
                          { code: 'EXPRESS', label: 'Express' },
                          { code: 'KILAT', label: 'Kilat' },
                        ] as const
                      ).map((pkg) => {
                        const active = speedPackage === pkg.code;
                        return (
                          <button
                            key={pkg.code}
                            type="button"
                            onClick={() => setSpeedPackage(pkg.code)}
                            className={cn(
                              'rounded-[6px] text-[13px] transition-all',
                              active
                                ? 'bg-white text-slate-900 font-semibold shadow-xs'
                                : 'text-slate-600 font-medium hover:text-slate-900'
                            )}
                          >
                            {pkg.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {weightError ? (
                  <p className="text-xs text-rose-600 mt-1.5" role="alert">
                    {weightError}
                  </p>
                ) : (
                  <p className="text-xs text-slate-500 mt-1.5">
                    Lebih dari 0 kg hingga maksimal {MAX_LAUNDRY_WEIGHT_KG} kg (opsional bila hanya satuan).
                  </p>
                )}
              </div>

              {/* Layanan tambahan */}
              <div>
                <span className="text-[13px] font-semibold text-slate-600 block mb-1.5">
                  Layanan tambahan
                </span>
                <div className="bg-slate-100 p-1 rounded-lg grid grid-cols-3 gap-1 h-11">
                  {(
                    [
                      { code: 'TIDAK_ADA', label: 'Tidak ada' },
                      { code: 'SETRIKA', label: 'Setrika' },
                      { code: 'TREATMENT', label: 'Treatment' },
                    ] as const
                  ).map((opt) => {
                    const active = additionalOption === opt.code;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => setAdditionalOption(opt.code)}
                        className={cn(
                          'rounded-[6px] text-[13px] transition-all',
                          active
                            ? 'bg-white text-slate-900 font-semibold shadow-xs'
                            : 'text-slate-600 font-medium hover:text-slate-900'
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Satuan terdeteksi / tambahan */}
              <div className="flex flex-col gap-2">
                {satuanDraft.map((s) => (
                  <div
                    key={s.itemId}
                    className="border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Bed className="w-4 h-4 text-brand-600 shrink-0" />
                      <span className="text-sm text-slate-900 truncate">
                        {s.name} × {s.quantity}
                      </span>
                      <span className="text-xs text-slate-500 hidden sm:inline">
                        (satuan, dari catatan)
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-semibold text-slate-900 tabular-nums">
                        {formatRupiah(s.price * s.quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveSatuanItem(s.itemId)}
                        aria-label={`Hapus ${s.name}`}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                <div className="flex items-center gap-2">
                  <select
                    aria-label="Tambah item satuan"
                    value={pickerItemId}
                    onChange={(e) => setPickerItemId(e.target.value)}
                    className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:outline-none focus:border-brand-600"
                  >
                    {SATUAN_CATALOG.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({formatRupiah(item.price)})
                      </option>
                    ))}
                  </select>
                  <Button variant="secondary" size="sm" onClick={handleAddSatuanItem}>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah satuan</span>
                  </Button>
                </div>
              </div>

              {/* Kalkulasi otomatis */}
              <div className="flex flex-col gap-1.5 pt-1 text-sm">
                {validWeightKg > 0 && (
                  <div className="flex items-center justify-between text-slate-600">
                    <span className="tabular-nums">
                      Kiloan {formatWeightId(validWeightKg)} kg ×{' '}
                      {formatRupiah(pricing.pricePerKg)}
                    </span>
                    <span className="text-slate-900 tabular-nums">
                      {formatRupiah(pricing.rawKiloanPrice)}
                    </span>
                  </div>
                )}

                {pricing.roundingDelta !== 0 && (
                  <div className="flex items-center justify-between text-slate-600">
                    <span>
                      {pricing.roundingDelta < 0 ? 'Pembulatan ke bawah' : 'Pembulatan tunai'}
                    </span>
                    <span className="text-slate-900 tabular-nums">
                      {formatRupiah(pricing.roundingDelta)}
                    </span>
                  </div>
                )}

                {pricing.additionalFee > 0 && (
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Treatment noda / khusus</span>
                    <span className="text-slate-900 tabular-nums">
                      {formatRupiah(pricing.additionalFee)}
                    </span>
                  </div>
                )}

                {pricing.combinedSatuanPrice > 0 && (
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Satuan</span>
                    <span className="text-slate-900 tabular-nums">
                      {formatRupiah(pricing.combinedSatuanPrice)}
                    </span>
                  </div>
                )}

                <div className="border-t border-dashed border-slate-300 pt-2 mt-1 flex items-end justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">Total otomatis</span>
                  <span className="text-[26px] font-bold text-slate-900 leading-tight tabular-nums">
                    {formatRupiah(pricing.totalPrice)}
                  </span>
                </div>
              </div>

              <Button
                variant="primary"
                size="lg"
                disabled={isSaving}
                onClick={handleSaveAndSendNota}
                className="w-full h-[52px] text-base"
              >
                <Send className="w-4 h-4" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan & Kirim Nota ke WA'}</span>
              </Button>

              <a
                href={toWhatsAppLink(
                  selectedItem.customerPhone,
                  `Halo Kak ${selectedItem.customerName}, kami dari JB Laundry mengonfirmasi pesanan pick-up #${selectedItem.orderCode}.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 rounded-lg border border-green-600 text-green-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-green-50 transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Chat pelanggan dulu via WhatsApp</span>
              </a>
            </>
          )}
        </aside>
      </div>

      {/* Modal Link & QR Form Pick-Up (Figma 250:955) */}
      <PickupQrModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        onCopySuccess={() =>
          pushToast('success', 'Link form pick-up disalin', 'Siap dibagikan ke pelanggan.')
        }
      />

      {/* Modal Nota Siap Dikirim via WhatsApp (Figma 249:955) */}
      {readyNotice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-ready-wa-title"
          className="fixed inset-0 z-50 flex items-center justify-end bg-slate-900/45"
        >
          <div className="bg-white w-full max-w-[440px] h-full p-6 flex flex-col justify-between shadow-2xl overflow-y-auto">
            <div>
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <p className="text-xs text-slate-500 tabular-nums">{readyNotice.orderCode}</p>
                  <h3 id="modal-ready-wa-title" className="text-lg font-bold text-slate-900">
                    Nota siap dikirim
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReadyNotice(null)}
                  aria-label="Tutup panel nota"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="py-8 flex flex-col items-center text-center gap-2">
                <div className="w-12 h-12 rounded-full bg-green-100 text-green-700 flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <p className="text-sm text-slate-500 mt-2">Total final</p>
                <p className="text-[32px] font-bold text-slate-900 tabular-nums">
                  {formatRupiah(readyNotice.totalPrice)}
                </p>
                <p className="text-xs text-slate-600 max-w-xs leading-[18px]">
                  Status pesanan sekarang <span className="font-semibold">Diterima</span>. Kirim nota agar pelanggan tahu harga dan estimasi selesai ({readyNotice.estimateDateLabel}, {readyNotice.estimateTimeLabel}).
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <a
                  href={toWhatsAppLink(readyNotice.customerPhone, readyNotice.waText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-11 rounded-lg bg-brand-600 text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-brand-800 transition-colors"
                >
                  <Send className="w-4 h-4" />
                  <span>Kirim Nota via WhatsApp</span>
                </a>

                <Link
                  to={`/nota/${encodeURIComponent(readyNotice.orderId)}`}
                  className="w-full h-11 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-slate-50"
                >
                  <Sparkles className="w-4 h-4 text-brand-600" />
                  <span>Lihat Nota Digital</span>
                </Link>

                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => setReadyNotice(null)}
                  className="w-full"
                >
                  Kembali ke antrean
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default AntreanPickUpPage;
