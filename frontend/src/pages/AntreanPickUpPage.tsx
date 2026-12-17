import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bed,
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageCircle,
  Plus,
  QrCode,
  RotateCcw,
  Scale,
  Send,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { PickupQrModal } from '../components/pos/PickupQrModal';
import { Button } from '../components/ui/button';
import { Drawer } from '../components/ui/drawer';
import { Input } from '../components/ui/input';
import { Segmented } from '../components/ui/segmented';
import { StatusDot } from '../components/ui/status';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import {
  AdditionalService,
  KiloanWashMode,
  PickupAlertTag,
  PickupQueueItem,
  SatuanItemKind,
  SatuanSizeCode,
  SelectedSatuanItem,
  SpeedPackage,
  SpreiType,
  TariffCatalog,
} from '../types/pos';
import {
  formatCompletionEstimate,
  formatIndonesianDateInfo,
  formatRupiah,
  formatWeightId,
  getRoundedWeightPreview,
  MAX_LAUNDRY_WEIGHT_KG,
  normalizePhone,
  parseRupiahInput,
  parseWeightInput,
  sanitizeWeightInput,
  toWhatsAppLink,
  validateIndonesianPhone08,
  validateLaundryWeight,
} from '../utils/format';
import { formatChecklistSummary } from '../utils/pickupAi';
import {
  calculatePosPrice,
  DEFAULT_TARIFF_CATALOG,
  formatSatuanItemDisplayName,
  formatThousandsId,
  getActiveSpeedPackages,
  isWashModeAvailable,
  MAX_SATUAN_PRICE,
  parseFlexiblePillowcaseCount,
  resolveSafeSpeedPackage,
  SATUAN_CATALOG,
  SATUAN_SIZE_OPTIONS,
  serializeSelectedSatuanItems,
  SPREI_TYPE_OPTIONS,
} from '../utils/pricing';
import { createOrder, fetchTariffCatalog } from '../services/posApi';
import { ApiErrorShape } from '../lib/axios';
import { saveOrderCashier } from '../utils/orderCashierStore';
import { saveOrderItems } from '../utils/orderItemsStore';

type AdditionalOption = 'TIDAK_ADA' | 'SETRIKA' | 'TREATMENT';

interface PickupSatuanDraftItem {
  draftKey: string;
  itemId: string;
  baseName: string;
  name: string;
  price: number;
  quantity: number;
  kind?: SatuanItemKind;
  size?: SatuanSizeCode;
  spreiType?: SpreiType;
  pillowcaseCount?: number | null;
}

interface ReadyNoticeState {
  orderId: string;
  orderCode: string;
  trackingCode?: string | null;
  customerName: string;
  customerPhone: string;
  totalPrice: number;
  estimateDateLabel: string;
  estimateTimeLabel: string;
  waText: string;
}

const PACKAGE_OPTIONS = [
  { value: 'REGULER', label: 'Reguler' },
  { value: 'EXPRESS', label: 'Express' },
  { value: 'KILAT', label: 'Kilat' },
] as const;

const ADDON_OPTIONS = [
  { value: 'TIDAK_ADA', label: 'Tanpa tambahan' },
  { value: 'SETRIKA', label: 'Setrika saja' },
  { value: 'TREATMENT', label: 'Treatment' },
] as const;

function NoteTag({ tag }: { tag: PickupAlertTag }): JSX.Element {
  const Icon = tag.kind === 'satuan' ? Bed : tag.kind === 'urgent' ? Clock : AlertTriangle;
  return (
    <span
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-full bg-ink/[0.05] px-2.5 text-caption font-semibold [&_svg]:size-3.5',
        tag.variant === 'danger' ? 'text-danger' : tag.variant === 'warning' ? 'text-warning' : 'text-ink-2'
      )}
    >
      <Icon aria-hidden="true" />
      {tag.label}
    </span>
  );
}

function FieldLabel({ htmlFor, children }: { htmlFor?: string; children: React.ReactNode }): JSX.Element {
  return htmlFor ? (
    <label htmlFor={htmlFor} className="text-[13px] font-semibold text-ink-2">
      {children}
    </label>
  ) : (
    <span className="text-[13px] font-semibold text-ink-2">{children}</span>
  );
}

export function AntreanPickUpPage(): JSX.Element {
  const { user, pickupQueue, refreshPickupQueue, updatePickupStatus, completePickupItem, addOrder, pushToast } = useApp();

  const [tariffCatalog, setTariffCatalog] = useState<TariffCatalog>(DEFAULT_TARIFF_CATALOG);
  const [sortOrder, setSortOrder] = useState<'oldest' | 'newest'>('oldest');
  const [selectedId, setSelectedId] = useState<string>('');
  const [weightInput, setWeightInput] = useState<string>('');
  const [customerPhoneDraft, setCustomerPhoneDraft] = useState<string>('');
  const [phoneError, setPhoneError] = useState<string | undefined>(undefined);
  const [speedPackage, setSpeedPackage] = useState<SpeedPackage>('REGULER');
  const [additionalOption, setAdditionalOption] = useState<AdditionalOption>('TIDAK_ADA');
  const [satuanDraft, setSatuanDraft] = useState<PickupSatuanDraftItem[]>([]);
  const [pickerItemId, setPickerItemId] = useState<string>(SATUAN_CATALOG[0].id);
  const [pickerSize, setPickerSize] = useState<SatuanSizeCode | ''>('K');
  const [pickerSpreiType, setPickerSpreiType] = useState<SpreiType>('BIASA');
  const [pickerPillowcaseText, setPickerPillowcaseText] = useState<string>('');
  const [pickerPrice, setPickerPrice] = useState<number>(0);
  const [pickerPriceText, setPickerPriceText] = useState<string>('');
  const [pickerError, setPickerError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [qrOpen, setQrOpen] = useState<boolean>(false);
  const [readyNotice, setReadyNotice] = useState<ReadyNoticeState | null>(null);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [weightError, setWeightError] = useState<string | undefined>(undefined);

  const now = useMemo(() => new Date(), []);
  const dateInfo = useMemo(() => formatIndonesianDateInfo(now), [now]);

  useEffect(() => {
    void refreshPickupQueue();
  }, [refreshPickupQueue]);

  useEffect(() => {
    let active = true;
    fetchTariffCatalog().then((cat) => {
      if (active) setTariffCatalog(cat);
    });
    return () => {
      active = false;
    };
  }, []);

  const sortedPickupQueue = useMemo(
    () => (sortOrder === 'oldest' ? [...pickupQueue].reverse() : pickupQueue),
    [pickupQueue, sortOrder]
  );

  const selectedItem: PickupQueueItem | null = useMemo(() => {
    if (sortedPickupQueue.length === 0) return null;
    return sortedPickupQueue.find((q) => q.id === selectedId) ?? sortedPickupQueue[0];
  }, [sortedPickupQueue, selectedId]);

  useEffect(() => {
    if (!selectedItem) return;
    setSatuanDraft(
      selectedItem.detectedSatuan.map((s, idx) => {
        const catalogMeta = SATUAN_CATALOG.find((c) => c.id === s.itemId);
        const sizeMatch = s.name.match(/\[(K|B|J)\]$/);
        const parsedSize = sizeMatch ? (sizeMatch[1] as SatuanSizeCode) : undefined;
        const parsedSpreiType: SpreiType | undefined =
          catalogMeta?.kind === 'sprei'
            ? /^Sprei Rample/i.test(s.name)
              ? 'RAMPLE'
              : 'BIASA'
            : undefined;
        const pillowMatch = s.name.match(/\((\d+)\s+Sarung Bantal\)/i);
        const parsedPillowCount = pillowMatch ? Number.parseInt(pillowMatch[1], 10) : undefined;

        return {
          draftKey: `${s.itemId}-detected-${idx}`,
          itemId: s.itemId,
          baseName: catalogMeta?.name ?? s.name,
          name: s.name,
          price: 0,
          quantity: Math.max(1, s.quantity),
          kind: catalogMeta?.kind,
          ...(parsedSize ? { size: parsedSize } : {}),
          ...(parsedSpreiType ? { spreiType: parsedSpreiType } : {}),
          ...(parsedPillowCount !== undefined ? { pillowcaseCount: parsedPillowCount } : {}),
        };
      })
    );
    setWeightInput('');
    setWeightError(undefined);
    setCustomerPhoneDraft(selectedItem.customerPhone || '');
    setPhoneError(undefined);
    setPickerItemId(SATUAN_CATALOG[0].id);
    setPickerSize('K');
    setPickerSpreiType('BIASA');
    setPickerPillowcaseText('');
    setPickerPrice(0);
    setPickerPriceText('');
    setPickerError(undefined);
    setSpeedPackage('REGULER');
    const hasStain = selectedItem.aiTags.some((t) =>
      /noda/i.test(t.label)
    );
    setAdditionalOption(hasStain && tariffCatalog.treatmentActive ? 'TREATMENT' : 'TIDAK_ADA');
  }, [selectedItem?.id]);

  const handleTogglePickupStatus = async (item: PickupQueueItem): Promise<void> => {
    const nextStatus = item.status === 'MENUNGGU_JEMPUT' ? 'MENUNGGU_TIMBANG' : 'MENUNGGU_JEMPUT';
    try {
      await updatePickupStatus(item.id, nextStatus);
      if (nextStatus === 'MENUNGGU_TIMBANG') {
        pushToast(
          'success',
          'Pesanan sudah dijemput',
          `${item.customerName} (${item.orderCode}) berstatus Menunggu Timbang.`
        );
      } else {
        pushToast(
          'info',
          'Status jemput dibatalkan',
          `${item.customerName} (${item.orderCode}) dikembalikan ke Menunggu Jemput.`
        );
      }
    } catch {
      // Toast error sudah ditangani AppContext
    }
  };

  const handleSelectCard = (item: PickupQueueItem): void => {
    setSelectedId(item.id);
    setReadyNotice(null);
    setDrawerOpen(true);
  };

  const closeDrawer = (): void => {
    setDrawerOpen(false);
    setReadyNotice(null);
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
    const sanitized = sanitizeWeightInput(raw);
    setWeightInput(sanitized);
    setWeightError(validateLaundryWeight(sanitized, 'live'));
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
        item: { id: s.itemId, name: s.name, price: s.price, kind: s.kind },
        baseName: s.baseName,
        quantity: s.quantity,
        subtotal: s.price * s.quantity,
        ...(s.size ? { size: s.size } : {}),
        ...(s.spreiType ? { spreiType: s.spreiType } : {}),
        ...(s.pillowcaseCount !== undefined ? { pillowcaseCount: s.pillowcaseCount } : {}),
      })),
    [satuanDraft]
  );

  const isIronOnlyAvailable = isWashModeAvailable(tariffCatalog, 'IRON_ONLY');
  const isTreatmentActive = tariffCatalog.treatmentActive;
  const washMode: KiloanWashMode =
    additionalOption === 'SETRIKA' && isIronOnlyAvailable ? 'IRON_ONLY' : 'COMPLETE';
  const hasTreatment = additionalOption === 'TREATMENT' && isTreatmentActive;

  useEffect(() => {
    if (additionalOption === 'SETRIKA' && !isIronOnlyAvailable) {
      setAdditionalOption('TIDAK_ADA');
    } else if (additionalOption === 'TREATMENT' && !isTreatmentActive) {
      setAdditionalOption('TIDAK_ADA');
    }
    const effectiveWashMode: KiloanWashMode =
      additionalOption === 'SETRIKA' && isIronOnlyAvailable ? 'IRON_ONLY' : 'COMPLETE';
    const safePkg = resolveSafeSpeedPackage(tariffCatalog, effectiveWashMode, speedPackage);
    if (safePkg !== speedPackage) {
      setSpeedPackage(safePkg);
    }
  }, [tariffCatalog, additionalOption, speedPackage, isIronOnlyAvailable, isTreatmentActive]);

  const availablePackageOptions = useMemo(() => {
    const activePkgs = new Set(getActiveSpeedPackages(tariffCatalog, washMode));
    return PACKAGE_OPTIONS.filter((opt) => activePkgs.has(opt.value));
  }, [tariffCatalog, washMode]);

  const availableAddonOptions = useMemo(
    () =>
      ADDON_OPTIONS.filter((opt) => {
        if (opt.value === 'SETRIKA') return isIronOnlyAvailable;
        if (opt.value === 'TREATMENT') return isTreatmentActive;
        return true;
      }),
    [isIronOnlyAvailable, isTreatmentActive]
  );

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

  const activePickerItem = useMemo(
    () => SATUAN_CATALOG.find((item) => item.id === pickerItemId) ?? SATUAN_CATALOG[0],
    [pickerItemId]
  );

  const handlePickerItemChange = (nextItemId: string): void => {
    setPickerItemId(nextItemId);
    const nextItem = SATUAN_CATALOG.find((item) => item.id === nextItemId);
    setPickerSize(nextItem?.kind === 'sized' ? 'K' : '');
    setPickerSpreiType('BIASA');
    setPickerPillowcaseText('');
    setPickerError(undefined);
  };

  const handleAddSatuanItem = (): void => {
    const found = activePickerItem;
    if (!found) return;
    if (found.kind === 'sized' && !pickerSize) {
      setPickerError('Pilih ukuran (K/B/J) terlebih dahulu.');
      return;
    }
    if (pickerPrice <= 0) {
      setPickerError('Ketik harga per item terlebih dahulu.');
      return;
    }
    if (pickerPrice > MAX_SATUAN_PRICE) {
      setPickerError('Harga per item maksimal Rp100.000.000.');
      return;
    }
    setPickerError(undefined);
    if (!weightInput.trim()) {
      setWeightError(undefined);
    }

    const spreiType = found.kind === 'sprei' ? pickerSpreiType : undefined;
    const pillowcaseCount =
      found.kind === 'sprei' ? parseFlexiblePillowcaseCount(pickerPillowcaseText) : undefined;
    const size = found.kind === 'sized' && pickerSize ? pickerSize : undefined;
    const displayName = formatSatuanItemDisplayName({
      baseName: found.name,
      kind: found.kind,
      spreiType,
      pillowcaseCount,
      size,
    });
    const draftKey = [
      found.id,
      size ?? '',
      spreiType ?? '',
      pillowcaseCount ?? '',
      pickerPrice,
    ].join('|');

    setSatuanDraft((prev) => {
      const existing = prev.find((p) => p.draftKey === draftKey);
      if (existing) {
        return prev.map((p) =>
          p.draftKey === draftKey ? { ...p, quantity: p.quantity + 1 } : p
        );
      }
      return [
        ...prev,
        {
          draftKey,
          itemId: found.id,
          baseName: found.name,
          name: displayName,
          price: pickerPrice,
          quantity: 1,
          kind: found.kind,
          ...(size ? { size } : {}),
          ...(spreiType ? { spreiType } : {}),
          ...(pillowcaseCount !== undefined ? { pillowcaseCount } : {}),
        },
      ];
    });
    setPickerPrice(0);
    setPickerPriceText('');
    setPickerPillowcaseText('');
  };

  const handleRemoveSatuanItem = (draftKey: string): void => {
    setSatuanDraft((prev) => prev.filter((p) => p.draftKey !== draftKey));
  };

  const handleDraftItemPriceChange = (draftKey: string, raw: string): void => {
    const numeric = parseRupiahInput(raw);
    setSatuanDraft((prev) =>
      prev.map((p) => (p.draftKey === draftKey ? { ...p, price: numeric } : p))
    );
  };

  const handleSaveAndSendNota = async (): Promise<void> => {
    if (!selectedItem || isSaving) return;

    const effectivePhone = (selectedItem.customerPhone || customerPhoneDraft).trim();
    const nextPhoneErr = validateIndonesianPhone08(effectivePhone, 'final');
    if (nextPhoneErr) {
      setPhoneError(nextPhoneErr);
      const phoneEl = document.getElementById('pickup-drawer-phone');
      phoneEl?.focus();
      pushToast('error', 'Nomor WhatsApp belum valid', nextPhoneErr);
      return;
    }
    setPhoneError(undefined);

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
    const unpricedSatuan = satuanDraft.find((item) => item.price <= 0);
    if (unpricedSatuan) {
      setPickerError(`Isi harga untuk ${unpricedSatuan.name} sebelum menerbitkan nota.`);
      pushToast(
        'error',
        'Harga item satuan belum diisi',
        `Lengkapi harga per item untuk ${unpricedSatuan.name} atau hapus item tersebut.`
      );
      return;
    }
    const overMaxSatuan = satuanDraft.find(
      (item) => item.price > MAX_SATUAN_PRICE || item.price * item.quantity > MAX_SATUAN_PRICE
    );
    if (overMaxSatuan || pricing.combinedSatuanPrice > MAX_SATUAN_PRICE) {
      setPickerError('Nominal item satuan melebihi batas maksimal Rp100.000.000.');
      pushToast(
        'error',
        'Nominal item satuan terlalu besar',
        'Nominal satuan tidak boleh melebihi Rp100.000.000.'
      );
      return;
    }
    if (weightInput.trim() && validWeightKg > 0) {
      setWeightInput(formatWeightId(validWeightKg));
    }

    setIsSaving(true);
    const est = formatCompletionEstimate(now, pricing.durationHours);
    const clothingType =
      validWeightKg > 0 && selectedSatuanEntries.length > 0
        ? 'BIASA_SATUAN'
        : validWeightKg > 0
        ? 'BIASA'
        : 'SATUAN';

    const safePkg =
      clothingType === 'SATUAN'
        ? resolveSafeSpeedPackage(tariffCatalog, 'COMPLETE', speedPackage)
        : resolveSafeSpeedPackage(tariffCatalog, washMode, speedPackage);

    const laundryType = clothingType !== 'SATUAN' && washMode === 'IRON_ONLY' ? 'KHUSUS' : safePkg;
    let additionalService: AdditionalService = 'TIDAK_ADA';
    if (clothingType !== 'SATUAN') {
      if (washMode === 'IRON_ONLY') {
        additionalService =
          safePkg === 'EXPRESS'
            ? 'SETRIKA_EXPRESS'
            : safePkg === 'KILAT'
            ? 'SETRIKA_KILAT'
            : 'SETRIKA';
      } else if (hasTreatment) {
        additionalService = 'TREATMENT';
      }
    }

    const satuanNote =
      selectedSatuanEntries.length > 0
        ? `[Satuan: ${selectedSatuanEntries
            .map((s) => `${s.item.name} x${s.quantity} (${formatRupiah(s.item.price)})`)
            .join(', ')}]`
        : '';
    const combinedNotes = [selectedItem.note, `Wadah: ${selectedItem.bagLabel}`, satuanNote]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 500);

    const normalizedCustomerPhone = normalizePhone(effectivePhone);
    let savedId = selectedItem.orderCode;
    let savedCode = selectedItem.orderCode;
    let savedTrackingCode: string | null = null;
    let authoritativeTotal = pricing.totalPrice;
    let authoritativePricePerKg = pricing.pricePerKg;
    let authoritativeAdditionalFee = pricing.additionalFee;

    try {
      const res = await createOrder({
        customer_name: selectedItem.customerName,
        customer_phone: normalizedCustomerPhone,
        pickup_address: selectedItem.pickupLocation,
        order_source: 'WHATSAPP',
        clothing_type: clothingType,
        laundry_type: laundryType,
        additional_service: additionalService,
        weight_kg: clothingType === 'SATUAN' ? 0 : validWeightKg,
        satuan_price: pricing.combinedSatuanPrice,
        notes: combinedNotes || null,
        ai_extracted_metadata:
          selectedSatuanEntries.length > 0
            ? {
                satuan_items: serializeSelectedSatuanItems(selectedSatuanEntries),
                dry_clean_items: [],
              }
            : null,
      });
      savedId = res.data.id;
      savedCode = res.data.order_code;
      savedTrackingCode = res.data.tracking_code ?? null;
      if (res.data.total_price > 0) authoritativeTotal = res.data.total_price;
      if (res.data.price_per_kg > 0) authoritativePricePerKg = res.data.price_per_kg;
      if (typeof res.data.additional_fee === 'number') {
        authoritativeAdditionalFee = res.data.additional_fee;
      }
    } catch (err) {
      const apiErr = err as ApiErrorShape;
      setIsSaving(false);
      pushToast(
        'error',
        'Gagal menerbitkan nota',
        apiErr?.message || 'Pesanan belum tersimpan ke server. Item tetap aman di antrean.'
      );
      return;
    }

    const actualRawKiloan =
      clothingType !== 'SATUAN' && validWeightKg > 0
        ? Math.round((Math.round(validWeightKg * 100) * authoritativePricePerKg) / 100)
        : 0;
    const actualSubtotalRaw =
      actualRawKiloan + authoritativeAdditionalFee + pricing.combinedSatuanPrice;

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
      trackingCode: savedTrackingCode,
      customerName: selectedItem.customerName,
      customerPhone: normalizedCustomerPhone,
      pickupAddress: selectedItem.pickupLocation,
      orderSource: 'WHATSAPP',
      serviceSummary,
      serviceTab: clothingType === 'SATUAN' ? 'SATUAN' : 'KILOAN',
      washModeLabel: washMode === 'IRON_ONLY' ? 'Setrika Saja' : 'Cuci + Setrika Lengkap',
      packageLabel: pkgLabel,
      weightKg: validWeightKg,
      pricePerKg: authoritativePricePerKg,
      rawKiloanPrice: actualRawKiloan,
      additionalFee: authoritativeAdditionalFee,
      selectedSatuan: selectedSatuanEntries,
      subtotalRaw: actualSubtotalRaw,
      roundingDelta: authoritativeTotal - actualSubtotalRaw,
      totalPrice: authoritativeTotal,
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

    saveOrderCashier(savedId, user.name);
    saveOrderItems(savedId, { selectedSatuan: selectedSatuanEntries, selectedDryClean: [] });

    const receiptUrl = `${window.location.origin}/nota/${encodeURIComponent(savedId)}`;
    const waText =
      `*JB LAUNDRY — Java Brothers*\n` +
      `Nota Pick-Up: *#${savedCode}*\n` +
      (savedTrackingCode ? `Kode Lacak: *${savedTrackingCode}*\n` : '') +
      `Pelanggan: ${selectedItem.customerName}\n` +
      `--------------------------------\n` +
      (validWeightKg > 0
        ? `- Kiloan (${washMode === 'IRON_ONLY' ? 'Setrika Saja' : 'Cuci Komplit'} ${pkgLabel.split(' ')[0]}): ${formatWeightId(
            validWeightKg
          )} kg x ${formatRupiah(authoritativePricePerKg)} = ${formatRupiah(actualRawKiloan)}\n`
        : '') +
      selectedSatuanEntries
        .map(
          (s) =>
            `- ${s.item.name} x${s.quantity} = ${formatRupiah(s.subtotal)}\n`
        )
        .join('') +
      (authoritativeAdditionalFee > 0
        ? `- Treatment Noda / Khusus = ${formatRupiah(authoritativeAdditionalFee)}\n`
        : '') +
      (authoritativeTotal - actualSubtotalRaw !== 0
        ? `Pembulatan tunai: ${formatRupiah(authoritativeTotal - actualSubtotalRaw)}\n`
        : '') +
      `*Total Tagihan: ${formatRupiah(authoritativeTotal)}*\n` +
      `Status: *DITERIMA* (Belum Lunas)\n` +
      `Estimasi Selesai: ${est.dateLabel}, ${est.timeLabel}\n` +
      `Nota Digital: ${receiptUrl}\n` +
      `--------------------------------\n` +
      `Terima kasih telah mempercayakan cucian Anda di JB Laundry!`;

    try {
      await completePickupItem(selectedItem.id);
    } catch {
      // Nota sudah berhasil diterbitkan di server; antrean akan tersinkron pada polling berikutnya
    }
    setIsSaving(false);
    setReadyNotice({
      orderId: savedId,
      orderCode: savedCode,
      trackingCode: savedTrackingCode,
      customerName: selectedItem.customerName,
      customerPhone: normalizedCustomerPhone,
      totalPrice: authoritativeTotal,
      estimateDateLabel: est.dateLabel,
      estimateTimeLabel: est.timeLabel,
      waText,
    });
    pushToast(
      'success',
      `Nota #${savedCode} diterbitkan`,
      `Total ${formatRupiah(authoritativeTotal)} siap dikirim ke WhatsApp pelanggan.`
    );
  };

  const chatHref = (item: PickupQueueItem): string =>
    toWhatsAppLink(
      item.customerPhone,
      `Halo Kak ${item.customerName}, kami dari JB Laundry mengonfirmasi permintaan pick-up #${item.orderCode}.`
    );

  const qrButton = (
    <Button variant="secondary" onClick={() => setQrOpen(true)}>
      <QrCode aria-hidden="true" />
      Link &amp; QR form
    </Button>
  );

  const weighingBody = selectedItem && (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-inset bg-canvas px-4 py-3.5 text-ui">
        <div className="min-w-0">
          <dt className="text-caption text-ink-3">WhatsApp</dt>
          <dd className="mt-0.5 truncate font-semibold tabular-nums text-ink">
            {selectedItem.customerPhone || 'Belum diisi (dari Chat Web)'}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-caption text-ink-3">Wadah</dt>
          <dd className="mt-0.5 truncate font-semibold text-ink">{selectedItem.bagLabel}</dd>
        </div>
        <div className="col-span-2 min-w-0">
          <dt className="text-caption text-ink-3">Checklist pelanggan · {selectedItem.totalPieces} potong</dt>
          <dd className="mt-0.5 text-ink">{formatChecklistSummary(selectedItem.checklist) || 'Tidak diisi pelanggan'}</dd>
        </div>
      </dl>

      {!selectedItem.customerPhone && (
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="pickup-drawer-phone">Nomor WhatsApp pelanggan</FieldLabel>
          <Input
            id="pickup-drawer-phone"
            type="tel"
            inputMode="tel"
            value={customerPhoneDraft}
            onChange={(event) => {
              const val = event.target.value;
              setCustomerPhoneDraft(val);
              setPhoneError(validateIndonesianPhone08(val, 'live'));
            }}
            onBlur={() => {
              if (!customerPhoneDraft.trim()) return;
              setPhoneError(validateIndonesianPhone08(customerPhoneDraft, 'final'));
            }}
            placeholder="08xx-xxxx-xxxx"
            helperText="Wajib diisi sebelum menerbitkan nota digital."
            error={phoneError}
          />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="pickup-weight-input">Berat hasil timbang</FieldLabel>
        <Input
          id="pickup-weight-input"
          data-autofocus
          inputMode="decimal"
          value={weightInput}
          onChange={(event) => handleWeightInputChange(event.target.value)}
          onBlur={handleWeightBlur}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              handleWeightBlur();
            }
          }}
          placeholder="0,0"
          leadingIcon={<Scale />}
          trailingAddon="kg"
          helperText={
            !weightError && getRoundedWeightPreview(weightInput)
              ? `Dibulatkan otomatis menjadi ${getRoundedWeightPreview(weightInput)} kg.`
              : `Maksimal ${MAX_LAUNDRY_WEIGHT_KG} kg, hingga 2 angka di belakang koma (opsional bila hanya satuan).`
          }
          error={weightError}
          className="font-semibold tabular-nums"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <FieldLabel>Paket waktu</FieldLabel>
        <Segmented
          value={speedPackage}
          onChange={setSpeedPackage}
          options={availablePackageOptions}
          ariaLabel="Paket waktu"
          layoutId="antrean-package-indicator"
          className="w-full"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <FieldLabel>Layanan</FieldLabel>
        <Segmented
          value={additionalOption}
          onChange={setAdditionalOption}
          options={availableAddonOptions}
          ariaLabel="Layanan tambahan"
          layoutId="antrean-addon-indicator"
          size="sm"
          className="w-full"
        />
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="pickup-satuan-picker">Item satuan</FieldLabel>
          <select
            id="pickup-satuan-picker"
            value={pickerItemId}
            onChange={(event) => handlePickerItemChange(event.target.value)}
            className="h-11 w-full min-w-0 rounded-inset border border-field bg-white px-3.5 text-base font-semibold text-ink focus-visible:border-brand-600 sm:text-ui"
          >
            {SATUAN_CATALOG.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        {activePickerItem.kind === 'sized' && (
          <div className="flex flex-col gap-1.5">
            <FieldLabel>Ukuran</FieldLabel>
            <Segmented<SatuanSizeCode>
              value={pickerSize as SatuanSizeCode}
              onChange={(val) => {
                setPickerSize(val);
                setPickerError(undefined);
              }}
              options={SATUAN_SIZE_OPTIONS}
              ariaLabel="Ukuran item satuan"
              size="sm"
              className="w-full"
            />
          </div>
        )}

        {activePickerItem.kind === 'sprei' && (
          <>
            <div className="flex flex-col gap-1.5">
              <FieldLabel>Jenis sprei</FieldLabel>
              <Segmented<SpreiType>
                value={pickerSpreiType}
                onChange={setPickerSpreiType}
                options={SPREI_TYPE_OPTIONS}
                ariaLabel="Jenis sprei"
                size="sm"
                className="w-full"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="pickup-sprei-pillow">Jumlah Sarung Bantal</FieldLabel>
              <Input
                id="pickup-sprei-pillow"
                type="text"
                inputMode="numeric"
                value={pickerPillowcaseText}
                onChange={(event) => setPickerPillowcaseText(event.target.value.replace(/\D/g, ''))}
                placeholder="0"
                className="font-semibold tabular-nums"
              />
            </div>
          </>
        )}

        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="pickup-satuan-price">Harga per item</FieldLabel>
          <Input
            id="pickup-satuan-price"
            type="text"
            inputMode="numeric"
            leadingIcon={<span className="text-sm font-semibold text-ink-3">Rp</span>}
            value={pickerPriceText}
            onChange={(event) => {
              const numeric = parseRupiahInput(event.target.value);
              setPickerPrice(numeric);
              setPickerPriceText(formatThousandsId(numeric));
              setPickerError(undefined);
            }}
            placeholder="Ketik harga"
            className="font-semibold tabular-nums"
            error={pickerError}
          />
        </div>

        <Button variant="secondary" onClick={handleAddSatuanItem} className="w-full">
          <Plus aria-hidden="true" />
          Tambah
        </Button>

        {satuanDraft.length > 0 && (
          <ul className="divide-y divide-ink/[0.06] rounded-inset border border-ink/[0.08]">
            {satuanDraft.map((s) => (
              <li key={s.draftKey} className="flex flex-col gap-2 px-3.5 py-2.5 text-ui">
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 truncate text-ink">
                    {s.quantity > 1 ? `${s.quantity} × ${s.name}` : s.name}
                  </span>
                  <span className="font-semibold tabular-nums text-ink">
                    {formatRupiah(s.price * s.quantity)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveSatuanItem(s.draftKey)}
                    aria-label={`Hapus ${s.name}`}
                    className="flex size-9 items-center justify-center rounded-full text-ink-3 transition-colors duration-150 ease-out hover:bg-danger-soft hover:text-danger [&_svg]:size-4"
                  >
                    <Trash2 />
                  </button>
                </div>
                {s.price <= 0 && (
                  <Input
                    type="text"
                    inputMode="numeric"
                    leadingIcon={<span className="text-sm font-semibold text-ink-3">Rp</span>}
                    value={formatThousandsId(s.price)}
                    onChange={(event) => handleDraftItemPriceChange(s.draftKey, event.target.value)}
                    placeholder="Ketik harga per item"
                    className="font-semibold tabular-nums"
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <dl className="flex flex-col gap-2 border-t border-ink/[0.08] pt-4 text-ui tabular-nums text-ink-2">
        {validWeightKg > 0 && (
          <div className="flex justify-between gap-4">
            <dt>
              Kiloan {formatWeightId(validWeightKg)} kg × {formatRupiah(pricing.pricePerKg)}
            </dt>
            <dd className="font-semibold text-ink">{formatRupiah(pricing.rawKiloanPrice)}</dd>
          </div>
        )}
        {pricing.additionalFee > 0 && (
          <div className="flex justify-between gap-4">
            <dt>Treatment noda / khusus</dt>
            <dd className="font-semibold text-ink">{formatRupiah(pricing.additionalFee)}</dd>
          </div>
        )}
        {selectedSatuanEntries.map((entry, idx) => (
          <div key={`${entry.item.id}-${idx}`} className="flex justify-between gap-4">
            <dt className="min-w-0 truncate">
              {entry.quantity > 1 ? `${entry.quantity} × ${entry.item.name}` : entry.item.name}
            </dt>
            <dd className="shrink-0 font-semibold text-ink">{formatRupiah(entry.subtotal)}</dd>
          </div>
        ))}
        {pricing.roundingDelta !== 0 && (
          <div className="flex justify-between gap-4">
            <dt>Pembulatan</dt>
            <dd className="font-semibold text-ink">{formatRupiah(pricing.roundingDelta)}</dd>
          </div>
        )}
        <div className="mt-1 flex items-baseline justify-between gap-4 text-ink">
          <dt className="text-section font-bold">Total</dt>
          <dd className="text-[28px] font-extrabold leading-none tracking-[-0.015em]">{formatRupiah(pricing.totalPrice)}</dd>
        </div>
      </dl>
    </div>
  );

  const readyBody = readyNotice && (
    <div className="flex flex-col items-start gap-4 pt-2">
      <CheckCircle2 aria-hidden="true" className="size-8 text-success" />
      <div>
        <p className="text-caption font-semibold text-ink-3">Total final</p>
        <p className="mt-0.5 text-[34px] font-extrabold tabular-nums leading-none tracking-[-0.015em] text-ink">
          {formatRupiah(readyNotice.totalPrice)}
        </p>
      </div>
      <p className="text-body text-ink-2">
        Pesanan <span className="font-semibold text-ink">{readyNotice.customerName}</span> tercatat dengan status
        Diterima. Estimasi selesai {readyNotice.estimateDateLabel}, {readyNotice.estimateTimeLabel}.
      </p>
      <Link
        to={`/nota/${encodeURIComponent(readyNotice.orderId)}`}
        className="inline-flex items-center gap-1.5 text-ui font-semibold text-brand-700 underline-offset-4 hover:underline [&_svg]:size-4"
      >
        Lihat nota digital
        <ExternalLink aria-hidden="true" />
      </Link>
    </div>
  );

  return (
    <AppShell
      pageTitle="Antrean Pick-Up"
      pageSubtitle={dateInfo.headerDate}
      headerRight={qrButton}
      mobileHeaderRight={
        <button
          type="button"
          onClick={() => setQrOpen(true)}
          aria-label="Link dan QR form pick-up"
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors duration-150 ease-out hover:bg-white [&_svg]:size-5"
        >
          <QrCode />
        </button>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-section font-bold text-ink">
          {pickupQueue.length > 0 ? `${pickupQueue.length} menunggu diproses` : 'Antrean kosong'}
        </h2>
        {pickupQueue.length > 0 && (
          <div className="flex items-center gap-2">
            <p className="text-ui text-ink-3">
              {sortOrder === 'oldest'
                ? 'Urut dari yang paling lama masuk'
                : 'Urut dari yang paling baru masuk'}
            </p>
            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === 'oldest' ? 'newest' : 'oldest'))}
              aria-label={
                sortOrder === 'oldest'
                  ? 'Ubah urutan ke paling baru masuk'
                  : 'Ubah urutan ke paling lama masuk'
              }
              title={
                sortOrder === 'oldest'
                  ? 'Urutkan dari yang paling baru masuk'
                  : 'Urutkan dari yang paling lama masuk'
              }
              className="flex size-9 shrink-0 items-center justify-center rounded-full border border-field bg-white text-ink-2 transition-colors duration-150 ease-out hover:border-ink-3 hover:text-ink [&_svg]:size-4"
            >
              {sortOrder === 'oldest' ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />}
            </button>
          </div>
        )}
      </div>

      {sortedPickupQueue.length === 0 ? (
        <div className="rounded-surface border border-transparent bg-white px-6 py-12 text-center shadow-ring">
          <CheckCircle2 aria-hidden="true" className="mx-auto size-7 text-success" />
          <p className="mt-4 text-section font-bold text-ink">Semua permintaan pick-up sudah ditimbang</p>
          <p className="mx-auto mt-1 max-w-[46ch] text-ui text-ink-3">
            Permintaan baru masuk otomatis saat pelanggan mengisi form pick-up. Bagikan tautan atau QR-nya ke pelanggan.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button onClick={() => setQrOpen(true)}>
              <QrCode aria-hidden="true" />
              Bagikan form pick-up
            </Button>
            <Link
              to="/pickup"
              className="inline-flex h-11 items-center rounded-full px-4 text-[15px] font-semibold text-brand-700 transition-colors duration-150 ease-out hover:bg-brand-100/70"
            >
              Buka form
            </Link>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-ink/[0.07] rounded-surface border border-transparent bg-white shadow-ring">
          {sortedPickupQueue.map((item) => {
            const waiting = item.status === 'MENUNGGU_TIMBANG';
            const checklistText = formatChecklistSummary(item.checklist);
            return (
              <li key={item.id} className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-start sm:px-6">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <StatusDot tone={waiting ? 'progress' : 'neutral'}>
                      {waiting ? 'Menunggu timbang' : 'Menunggu jemput'}
                    </StatusDot>
                    <span className="text-caption tabular-nums text-ink-3">
                      {item.orderCode} · masuk {item.dateTimeLabel || item.receivedTime}
                    </span>
                  </div>
                  <p className="mt-2 text-section font-bold text-ink">{item.customerName}</p>
                  <p className="mt-0.5 text-ui text-ink-2">
                    {item.pickupLocation} · {item.bagLabel} · {item.totalPieces} potong
                  </p>
                  {checklistText && <p className="mt-0.5 text-ui text-ink-3">{checklistText}</p>}
                  {item.note && <p className="mt-2 max-w-[62ch] text-ui text-ink-2">“{item.note}”</p>}
                  {item.aiTags.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {item.aiTags.map((tag, idx) => (
                        <NoteTag key={`${item.id}-tag-${idx}`} tag={tag} />
                      ))}
                      <span className="text-caption text-ink-3">terbaca dari catatan</span>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap shrink-0 items-center gap-2 self-stretch sm:self-start">
                  <Button
                    variant="secondary"
                    onClick={() => void handleTogglePickupStatus(item)}
                    className={cn(
                      'flex-1 sm:flex-none',
                      !waiting && 'text-brand-700'
                    )}
                  >
                    {waiting ? <RotateCcw aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}
                    {waiting ? 'Batalkan Jemput' : 'Sudah Dijemput'}
                  </Button>
                  {item.customerPhone && (
                    <a
                      href={chatHref(item)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Chat ${item.customerName} di WhatsApp`}
                      title="Chat di WhatsApp"
                      className="flex size-11 shrink-0 items-center justify-center rounded-full text-success transition-colors duration-150 ease-out hover:bg-success-soft [&_svg]:size-5"
                    >
                      <MessageCircle />
                    </a>
                  )}
                  <Button
                    variant={selectedItem?.id === item.id && drawerOpen ? 'primary' : 'secondary'}
                    onClick={() => handleSelectCard(item)}
                    className="flex-1 sm:flex-none"
                  >
                    <Scale aria-hidden="true" />
                    Timbang
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Drawer
        open={drawerOpen && (Boolean(readyNotice) || Boolean(selectedItem))}
        onClose={closeDrawer}
        title={readyNotice ? 'Nota siap dikirim' : `Timbang · ${selectedItem?.customerName ?? ''}`}
        description={
          readyNotice
            ? `#${readyNotice.orderCode}${readyNotice.trackingCode ? ` · Kode Lacak ${readyNotice.trackingCode}` : ''}`
            : selectedItem
              ? `${selectedItem.orderCode} · ${selectedItem.pickupLocation}`
              : undefined
        }
        footer={
          readyNotice ? (
            <>
              <Button variant="ghost" onClick={closeDrawer}>
                Kembali ke antrean
              </Button>
              <a
                href={toWhatsAppLink(readyNotice.customerPhone, readyNotice.waText)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-success px-5 text-[15px] font-semibold text-white transition-[transform,background-color] duration-150 ease-out hover:bg-[#055C38] active:scale-[0.98] [&_svg]:size-[18px]"
              >
                <Send aria-hidden="true" />
                Kirim nota via WhatsApp
              </a>
            </>
          ) : selectedItem ? (
            <>
              {(selectedItem.customerPhone || customerPhoneDraft.trim()) && (
                <a
                  href={toWhatsAppLink(
                    selectedItem.customerPhone || customerPhoneDraft,
                    `Halo Kak ${selectedItem.customerName}, kami dari JB Laundry mengonfirmasi permintaan pick-up #${selectedItem.orderCode}.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-2 rounded-full px-4 text-[15px] font-semibold text-success transition-colors duration-150 ease-out hover:bg-success-soft [&_svg]:size-[18px]"
                >
                  <MessageCircle aria-hidden="true" />
                  Chat dulu
                </a>
              )}
              <Button disabled={isSaving} onClick={handleSaveAndSendNota}>
                <Send aria-hidden="true" />
                {isSaving ? 'Menyimpan…' : 'Simpan & terbitkan nota'}
              </Button>
            </>
          ) : undefined
        }
      >
        {readyNotice ? readyBody : weighingBody}
      </Drawer>

      <PickupQrModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        onCopySuccess={() => pushToast('success', 'Link form pick-up disalin', 'Siap dibagikan ke pelanggan.')}
      />
    </AppShell>
  );
}

export default AntreanPickUpPage;
