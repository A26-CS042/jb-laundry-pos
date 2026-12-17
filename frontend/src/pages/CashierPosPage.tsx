import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertCircle, Loader2, ReceiptText, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { CustomerCard } from '../components/pos/CustomerCard';
import { ServiceSelectionCard } from '../components/pos/ServiceSelectionCard';
import { SatuanItemFieldError, SatuanItemsCard } from '../components/pos/SatuanItemsCard';
import { NotesCard } from '../components/pos/NotesCard';
import { OrderSummaryPayment } from '../components/pos/OrderSummaryPayment';
import { OrderSuccessModal } from '../components/pos/OrderSuccessModal';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { useApp } from '../context/AppContext';
import {
  AdditionalService,
  AiParsedDraft,
  CashierPaymentSchedule,
  ClothingType,
  CreatedOrderData,
  CreateOrderPayload,
  KiloanWashMode,
  LaundryType,
  PaymentMethod,
  PosFieldErrorKey,
  PosFormErrors,
  SatuanCatalogItem,
  SatuanItemInputState,
  SelectedSatuanItem,
  ServiceTab,
  SpeedPackage,
  SubmittedReceipt,
  TariffCatalog,
} from '../types/pos';
import {
  buildWhatsAppReceiptText,
  formatCompletionEstimate,
  formatIndonesianDateInfo,
  formatRupiah,
  formatWeightId,
  generateDraftOrderCode,
  getPaymentMethodLabel,
  MAX_LAUNDRY_WEIGHT_KG,
  normalizePhone,
  parseRupiahInput,
  parseWeightInput,
  sanitizeWeightInput,
  validateIndonesianPhone08,
  validateLaundryWeight,
} from '../utils/format';
import {
  calculatePosPrice,
  DEFAULT_TARIFF_CATALOG,
  DRY_CLEAN_CATALOG,
  formatSatuanItemDisplayName,
  formatThousandsId,
  getTariffMapForMode,
  getWashModeLabel,
  isWashModeAvailable,
  MAX_SATUAN_PRICE,
  parseFlexiblePillowcaseCount,
  resolveSafeSpeedPackage,
  SATUAN_CATALOG,
  serializeSelectedSatuanItems,
} from '../utils/pricing';
import {
  createOrder,
  createTransaction,
  fetchOrderCount,
  fetchTariffCatalog,
} from '../services/posApi';
import { generatePaymentIdempotencyKey } from '../utils/transactions';
import { saveOrderCashier } from '../utils/orderCashierStore';
import { saveOrderItems } from '../utils/orderItemsStore';

interface ApiErrorShape {
  message?: string;
  status?: string;
  statusCode?: number;
  errors?: Array<{ field?: string; message?: string }> | null;
}

function buildSelectedItems(
  catalog: SatuanCatalogItem[],
  entries: Record<string, SatuanItemInputState>
): SelectedSatuanItem[] {
  return catalog
    .filter((item) => (entries[item.id]?.quantity ?? 0) > 0)
    .map((item) => {
      const entry = entries[item.id];
      const quantity = entry?.quantity ?? 0;
      const unitPrice = entry && entry.unitPrice > 0 ? Math.round(entry.unitPrice) : 0;
      const spreiType = item.kind === 'sprei' ? (entry?.spreiType ?? 'BIASA') : undefined;
      const pillowcaseCount =
        item.kind === 'sprei' ? parseFlexiblePillowcaseCount(entry?.pillowcaseCountText) : undefined;
      const size = item.kind === 'sized' && entry?.size ? entry.size : undefined;
      const displayName = formatSatuanItemDisplayName({
        baseName: item.name,
        kind: item.kind,
        spreiType,
        pillowcaseCount,
        size,
      });

      return {
        item: { ...item, name: displayName, price: unitPrice },
        baseName: item.name,
        quantity,
        subtotal: quantity * unitPrice,
        ...(size ? { size } : {}),
        ...(spreiType ? { spreiType } : {}),
        ...(pillowcaseCount !== undefined ? { pillowcaseCount } : {}),
      };
    });
}

function mapIroningAdditionalService(pkg: SpeedPackage): AdditionalService {
  if (pkg === 'EXPRESS') return 'SETRIKA_EXPRESS';
  if (pkg === 'KILAT') return 'SETRIKA_KILAT';
  return 'SETRIKA';
}

interface CashierLocationState {
  prefillDraft?: AiParsedDraft;
  rawWhatsappText?: string;
}

export function CashierPosPage(): JSX.Element {
  const location = useLocation();
  const routeState = (location.state as CashierLocationState | null) ?? null;
  const appliedPrefillRef = useRef<boolean>(false);
  const { user, orders, addOrder, pushToast } = useApp();

  // State asal autofill AI Parser WA (CS042-79)
  const [autofillMeta, setAutofillMeta] = useState<{
    isFallback: boolean;
    needsManualReview: boolean;
    intent: string;
    rawWhatsappText?: string;
    pickupAddress?: string;
  } | null>(null);

  // Data Pelanggan
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');

  // Layanan & Item Satuan
  const [serviceTab, setServiceTab] = useState<ServiceTab>('KILOAN');
  const [washMode, setWashMode] = useState<KiloanWashMode>('COMPLETE');
  const [speedPackage, setSpeedPackage] = useState<SpeedPackage>('REGULER');
  const [weightInput, setWeightInput] = useState<string>('');
  const [hasTreatment, setHasTreatment] = useState<boolean>(false);
  const [satuanEntries, setSatuanEntries] = useState<Record<string, SatuanItemInputState>>({});
  const [dryCleanEntries, setDryCleanEntries] = useState<Record<string, SatuanItemInputState>>({});
  const [satuanItemErrors, setSatuanItemErrors] = useState<Record<string, SatuanItemFieldError>>({});
  const [dryCleanItemErrors, setDryCleanItemErrors] = useState<Record<string, SatuanItemFieldError>>({});
  const [notes, setNotes] = useState<string>('');

  // Pembayaran
  const [paymentSchedule, setPaymentSchedule] = useState<CashierPaymentSchedule>('FULL');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [cashReceived, setCashReceived] = useState<number>(0);
  const [cashInputText, setCashInputText] = useState<string>('');
  const [dpAmount, setDpAmount] = useState<number>(0);
  const [dpInputText, setDpInputText] = useState<string>('');

  // Katalog & State API
  const [tariffCatalog, setTariffCatalog] = useState<TariffCatalog>(DEFAULT_TARIFF_CATALOG);
  const [isLoadingTariffs, setIsLoadingTariffs] = useState<boolean>(true);
  const [orderSequence, setOrderSequence] = useState<number>(() => orders.length + 1);

  // State Interaksi & Feedback
  const [fieldErrors, setFieldErrors] = useState<PosFormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingPaymentOrder, setPendingPaymentOrder] = useState<CreatedOrderData | null>(null);
  const paymentAttemptRef = useRef<{ signature: string; key: string } | null>(null);
  const [submittedReceipt, setSubmittedReceipt] = useState<SubmittedReceipt | null>(null);
  const [copiedReceipt, setCopiedReceipt] = useState<boolean>(false);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    let active = true;
    async function loadInitialData(): Promise<void> {
      const [catalog, count] = await Promise.all([fetchTariffCatalog(), fetchOrderCount()]);
      if (!active) return;
      setTariffCatalog(catalog);
      setIsLoadingTariffs(false);
      if (count !== null) {
        setOrderSequence(count + 1);
      }
    }
    loadInitialData();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const modeAvailable =
      serviceTab !== 'KILOAN' || isWashModeAvailable(tariffCatalog, washMode);
    if (!modeAvailable) {
      setWashMode('COMPLETE');
    }
    const effectiveMode: KiloanWashMode =
      serviceTab === 'KILOAN' && modeAvailable ? washMode : 'COMPLETE';
    const safePkg = resolveSafeSpeedPackage(tariffCatalog, effectiveMode, speedPackage);
    if (safePkg !== speedPackage) {
      setSpeedPackage(safePkg);
    }
    if (hasTreatment && !tariffCatalog.treatmentActive) {
      setHasTreatment(false);
    }
  }, [tariffCatalog, serviceTab, washMode, speedPackage, hasTreatment]);

  useEffect(() => {
    if (appliedPrefillRef.current || !routeState?.prefillDraft) return;
    appliedPrefillRef.current = true;
    const draft = routeState.prefillDraft;
    if (draft.customerName && draft.customerName !== 'Pelanggan WA') {
      setCustomerName(draft.customerName);
    }
    if (draft.customerPhone) {
      const cleanedDraftPhone = normalizePhone(draft.customerPhone);
      const localPhone = cleanedDraftPhone.startsWith('+62')
        ? `0${cleanedDraftPhone.slice(3).replace(/^0+/, '')}`
        : cleanedDraftPhone.startsWith('62')
        ? `0${cleanedDraftPhone.slice(2).replace(/^0+/, '')}`
        : draft.customerPhone;
      setCustomerPhone(localPhone);
      const phoneErr = validateIndonesianPhone08(localPhone, 'live');
      if (phoneErr) {
        setFieldErrors((prev) => ({ ...prev, customer_phone: phoneErr }));
      }
    }
    setServiceTab(draft.clothingType === 'SATUAN' ? 'SATUAN' : 'KILOAN');
    setWashMode(draft.washMode);
    setSpeedPackage(draft.speedPackage);
    setHasTreatment(draft.hasTreatment);
    if (draft.estimatedWeightKg > 0) {
      const rawWeight = sanitizeWeightInput(String(draft.estimatedWeightKg).replace('.', ','));
      setWeightInput(rawWeight);
      const weightErr = validateLaundryWeight(rawWeight, 'live');
      if (weightErr) {
        setFieldErrors((prev) => ({ ...prev, weight_kg: weightErr }));
      }
    }
    if (draft.satuanItems.length > 0) {
      const prefillEntries: Record<string, SatuanItemInputState> = {};
      for (const s of draft.satuanItems) {
        const unitPrice = s.price > 0 ? Math.round(s.price) : 0;
        prefillEntries[s.itemId] = {
          quantity: Math.max(1, s.quantity),
          unitPrice,
          priceText: formatThousandsId(unitPrice),
        };
      }
      setSatuanEntries(prefillEntries);
    }
    if (draft.notes) {
      setNotes(draft.notes);
    }
    setAutofillMeta({
      isFallback: draft.isFallback,
      needsManualReview: draft.needsManualReview,
      intent: draft.intent,
      rawWhatsappText: routeState.rawWhatsappText,
      pickupAddress: draft.pickupAddress,
    });
    pushToast(
      'info',
      'Form terisi otomatis dari Parser WA',
      draft.needsManualReview
        ? 'Periksa kembali berat & rincian layanan sebelum menerbitkan nota.'
        : 'Siap diverifikasi kasir sebelum menerbitkan nota.'
    );
  }, [routeState, pushToast]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const parsedWeight = useMemo(() => parseWeightInput(weightInput), [weightInput]);
  const isWeightOverLimit = useMemo(() => {
    if (serviceTab !== 'KILOAN') return false;
    const rawNormalized = weightInput.trim().replace(/\s+/g, '').replace(',', '.');
    const numericCandidate = /^\d+\.$/.test(rawNormalized)
      ? rawNormalized.slice(0, -1)
      : rawNormalized;
    if (!/^\d+(\.\d+)?$/.test(numericCandidate)) return false;
    const rawNumeric = Number(numericCandidate);
    return !Number.isFinite(rawNumeric) || rawNumeric > MAX_LAUNDRY_WEIGHT_KG;
  }, [serviceTab, weightInput]);

  const validWeightKg =
    !isWeightOverLimit &&
    Number.isFinite(parsedWeight) &&
    parsedWeight > 0 &&
    parsedWeight <= MAX_LAUNDRY_WEIGHT_KG
      ? parsedWeight
      : 0;

  const selectedSatuan: SelectedSatuanItem[] = useMemo(
    () => buildSelectedItems(SATUAN_CATALOG, satuanEntries),
    [satuanEntries]
  );

  const selectedDryClean: SelectedSatuanItem[] = useMemo(
    () => buildSelectedItems(DRY_CLEAN_CATALOG, dryCleanEntries),
    [dryCleanEntries]
  );

  const applyRounding = true;

  const pricing = useMemo(
    () =>
      calculatePosPrice({
        serviceTab,
        washMode,
        speedPackage,
        weightKg: validWeightKg,
        selectedSatuan,
        selectedDryClean,
        catalog: tariffCatalog,
        hasTreatment,
        customSatuanPrice: 0,
        customDryCleanPrice: 0,
        applyRounding,
      }),
    [
      serviceTab,
      washMode,
      speedPackage,
      validWeightKg,
      selectedSatuan,
      selectedDryClean,
      tariffCatalog,
      hasTreatment,
      applyRounding,
    ]
  );

  const dateInfo = useMemo(() => formatIndonesianDateInfo(now), [now]);
  const estimate = useMemo(
    () => formatCompletionEstimate(now, pricing.durationHours),
    [now, pricing.durationHours]
  );

  const draftOrderCode = useMemo(
    () => pendingPaymentOrder?.order_code || generateDraftOrderCode(orderSequence, now),
    [pendingPaymentOrder, orderSequence, now]
  );

  const washModeLabel =
    serviceTab === 'KILOAN' ? getWashModeLabel(washMode) : 'Pesanan Satuan';

  const activeTariffMap = getTariffMapForMode(tariffCatalog, washMode);
  const packageLabel = activeTariffMap[speedPackage].label;

  const clearFieldError = (key: PosFieldErrorKey): void => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const setOrClearFieldError = (key: PosFieldErrorKey, message?: string): void => {
    setFieldErrors((prev) => {
      if (!message) {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      }
      if (prev[key] === message) return prev;
      return { ...prev, [key]: message };
    });
  };

  const resetFormFields = useCallback(
    (showFeedbackToast = false) => {
      setCustomerName('');
      setCustomerPhone('');
      setServiceTab('KILOAN');
      setWashMode('COMPLETE');
      setSpeedPackage('REGULER');
      setWeightInput('');
      setHasTreatment(false);
      setSatuanEntries({});
      setDryCleanEntries({});
      setSatuanItemErrors({});
      setDryCleanItemErrors({});
      setNotes('');
      setPaymentSchedule('FULL');
      setPaymentMethod('CASH');
      setCashReceived(0);
      setCashInputText('');
      setDpAmount(0);
      setDpInputText('');
      setFieldErrors({});
      setSubmitError(null);
      setPendingPaymentOrder(null);
      paymentAttemptRef.current = null;
      setCopiedReceipt(false);
      setAutofillMeta(null);
      if (showFeedbackToast) {
        pushToast('info', 'Form dikosongkan', 'Siap menerima transaksi pelanggan berikutnya.');
      }
    },
    [pushToast]
  );

  const handleCashInputChange = (raw: string): void => {
    clearFieldError('cash_received');
    const numeric = parseRupiahInput(raw);
    setCashReceived(numeric);
    setCashInputText(numeric > 0 ? formatRupiah(numeric) : '');
  };

  const handleQuickCashSelect = (amount: number): void => {
    clearFieldError('cash_received');
    setCashReceived(amount);
    setCashInputText(amount > 0 ? formatRupiah(amount) : '');
  };

  const handleDpInputChange = (raw: string): void => {
    clearFieldError('cash_received');
    const numeric = parseRupiahInput(raw);
    setDpAmount(numeric);
    setDpInputText(numeric > 0 ? formatRupiah(numeric) : '');
  };

  const handleQuickDpSelect = (amount: number): void => {
    clearFieldError('cash_received');
    setDpAmount(amount);
    setDpInputText(amount > 0 ? formatRupiah(amount) : '');
  };

  const handleSatuanEntryChange = (itemId: string, patch: Partial<SatuanItemInputState>): void => {
    clearFieldError('satuan');
    setSatuanItemErrors((prev) => {
      if (!prev[itemId]) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    setSatuanEntries((prev) => {
      const current = prev[itemId] ?? { quantity: 0, unitPrice: 0, priceText: '' };
      const nextQuantity =
        patch.quantity !== undefined ? Math.max(0, patch.quantity) : current.quantity;
      return {
        ...prev,
        [itemId]: {
          ...current,
          ...patch,
          quantity: nextQuantity,
        },
      };
    });
  };

  const handleDryCleanEntryChange = (
    itemId: string,
    patch: Partial<SatuanItemInputState>
  ): void => {
    clearFieldError('satuan');
    setDryCleanItemErrors((prev) => {
      if (!prev[itemId]) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    setDryCleanEntries((prev) => {
      const current = prev[itemId] ?? { quantity: 0, unitPrice: 0, priceText: '' };
      const nextQuantity =
        patch.quantity !== undefined ? Math.max(0, patch.quantity) : current.quantity;
      return {
        ...prev,
        [itemId]: {
          ...current,
          ...patch,
          quantity: nextQuantity,
        },
      };
    });
  };

  const validateForm = (): {
    errors: PosFormErrors;
    nextSatuanItemErrors: Record<string, SatuanItemFieldError>;
    nextDryCleanItemErrors: Record<string, SatuanItemFieldError>;
  } => {
    const errors: PosFormErrors = {};
    const nextSatuanItemErrors: Record<string, SatuanItemFieldError> = {};
    const nextDryCleanItemErrors: Record<string, SatuanItemFieldError> = {};

    if (!customerName.trim() || customerName.trim().length < 2) {
      errors.customer_name = 'Nama pelanggan wajib diisi (minimal 2 karakter).';
    }

    const phoneError = validateIndonesianPhone08(customerPhone, 'final');
    if (phoneError) {
      errors.customer_phone = phoneError;
    }

    if (serviceTab === 'KILOAN') {
      const weightError = validateLaundryWeight(weightInput, 'final');
      if (weightError) {
        errors.weight_kg = weightError;
      }
    } else if (selectedSatuan.length === 0 && selectedDryClean.length === 0) {
      errors.satuan =
        'Pilih minimal 1 item satuan atau dry clean sebelum menerbitkan nota.';
    }

    for (const entry of selectedSatuan) {
      const itemErr: SatuanItemFieldError = {};
      if (entry.item.kind === 'sized' && !entry.size) {
        itemErr.size = 'Pilih ukuran (K/B/J).';
      }
      if (entry.item.price <= 0) {
        itemErr.price = 'Isi harga per item.';
      } else if (entry.item.price > MAX_SATUAN_PRICE || entry.subtotal > MAX_SATUAN_PRICE) {
        itemErr.price = 'Nominal melebihi batas maksimal Rp100.000.000.';
      }
      if (itemErr.size || itemErr.price) {
        nextSatuanItemErrors[entry.item.id] = itemErr;
        errors.satuan =
          errors.satuan ||
          itemErr.price ||
          'Lengkapi ukuran dan harga per item untuk semua item satuan yang dipilih.';
      }
    }

    for (const entry of selectedDryClean) {
      const itemErr: SatuanItemFieldError = {};
      if (entry.item.kind === 'sized' && !entry.size) {
        itemErr.size = 'Pilih ukuran (K/B/J).';
      }
      if (entry.item.price <= 0) {
        itemErr.price = 'Isi harga per item.';
      } else if (entry.item.price > MAX_SATUAN_PRICE || entry.subtotal > MAX_SATUAN_PRICE) {
        itemErr.price = 'Nominal melebihi batas maksimal Rp100.000.000.';
      }
      if (itemErr.size || itemErr.price) {
        nextDryCleanItemErrors[entry.item.id] = itemErr;
        errors.satuan =
          errors.satuan ||
          itemErr.price ||
          'Lengkapi ukuran dan harga per item untuk semua item dry clean yang dipilih.';
      }
    }

    if (pricing.combinedSatuanPrice > MAX_SATUAN_PRICE) {
      errors.satuan = 'Total nominal satuan/dry clean melebihi batas maksimal Rp100.000.000.';
    }

    if (paymentSchedule === 'FULL' && paymentMethod === 'CASH') {
      if (pricing.totalPrice <= 0) {
        errors.general = errors.satuan || 'Total tagihan harus lebih dari Rp0.';
      } else if (cashReceived < pricing.totalPrice) {
        errors.cash_received = `Uang diterima kurang ${formatRupiah(
          pricing.totalPrice - cashReceived
        )} dari total tagihan.`;
      }
    } else if (paymentSchedule === 'DP') {
      if (pricing.totalPrice <= 0) {
        errors.general = errors.satuan || 'Total tagihan harus lebih dari Rp0.';
      } else if (dpAmount <= 0) {
        errors.cash_received = 'Nominal DP wajib diisi dan lebih dari Rp0.';
      } else if (dpAmount >= pricing.totalPrice) {
        errors.cash_received =
          'Nominal DP harus kurang dari total tagihan. Pilih Bayar lunas untuk membayar penuh.';
      }
    }

    return { errors, nextSatuanItemErrors, nextDryCleanItemErrors };
  };

  const scrollToFirstError = (errors: PosFormErrors): void => {
    const idMap: Array<[PosFieldErrorKey, string]> = [
      ['customer_name', 'customer-name'],
      ['customer_phone', 'customer-phone'],
      ['weight_kg', 'weight-kg'],
      ['satuan', 'section-item-satuan'],
      ['cash_received', paymentSchedule === 'DP' ? 'dp-amount' : 'cash-received'],
    ];

    for (const [key, elementId] of idMap) {
      if (errors[key]) {
        const el = document.getElementById(elementId);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (el instanceof HTMLInputElement) {
          el.focus({ preventScroll: true });
        }
        break;
      }
    }
  };

  const handleCopyDraftReceipt = async (): Promise<void> => {
    const text = buildWhatsAppReceiptText({
      orderCode: draftOrderCode,
      trackingCode: pendingPaymentOrder?.tracking_code ?? null,
      customerName: customerName || 'Pelanggan Walk-in',
      serviceTab,
      washModeLabel,
      packageLabel,
      weightKg: validWeightKg,
      pricePerKg: pricing.pricePerKg,
      rawKiloanPrice: pricing.rawKiloanPrice,
      additionalFee: pricing.additionalFee,
      customSatuanPrice: 0,
      customDryCleanPrice: 0,
      selectedSatuan,
      selectedDryClean,
      subtotalRaw: pricing.subtotalRaw,
      roundingDelta: pricing.roundingDelta,
      totalPrice: pricing.totalPrice,
      paymentStatus: paymentSchedule === 'FULL' ? 'PAID' : 'UNPAID',
      paymentMethod: paymentSchedule === 'LATER' ? null : paymentMethod,
      amountPaid:
        paymentSchedule === 'FULL'
          ? pricing.totalPrice
          : paymentSchedule === 'DP'
          ? dpAmount
          : 0,
      amountDue:
        paymentSchedule === 'FULL'
          ? 0
          : paymentSchedule === 'DP'
          ? Math.max(0, pricing.totalPrice - dpAmount)
          : pricing.totalPrice,
      cashReceived: paymentSchedule === 'FULL' && paymentMethod === 'CASH' ? cashReceived : undefined,
      changeAmount:
        paymentSchedule === 'FULL' && paymentMethod === 'CASH'
          ? Math.max(0, cashReceived - pricing.totalPrice)
          : undefined,
      estimateDateLabel: estimate.dateLabel,
      estimateTimeLabel: estimate.timeLabel,
      notes,
    });

    try {
      await navigator.clipboard.writeText(text);
      setCopiedReceipt(true);
      pushToast('success', 'Teks nota disalin', 'Siap ditempel ke chat WhatsApp pelanggan.');
      window.setTimeout(() => setCopiedReceipt(false), 2500);
    } catch {
      pushToast('error', 'Gagal menyalin teks', 'Browser memblokir akses clipboard otomatis.');
    }
  };

  /**
   * Pemetaan 3-dimensi selaras 100% dengan Project Hub, backend CS042-13,
   * & fitur Churn DS (Freq_Layanan_Tambahan = additional_service != TIDAK_ADA):
   * - Cuci + Setrika Lengkap -> REGULER/EXPRESS/KILAT + TIDAK_ADA (atau TREATMENT bila dicentang)
   * - Setrika Saja           -> KHUSUS + SETRIKA / SETRIKA_EXPRESS / SETRIKA_KILAT
   * - Cuci Saja              -> REGULER/EXPRESS/KILAT + LAINNYA (atau TREATMENT bila dicentang)
   */
  const buildOrderPayload = (): CreateOrderPayload => {
    let clothingType: ClothingType = 'BIASA';
    if (serviceTab === 'SATUAN') {
      clothingType = 'SATUAN';
    } else if (pricing.combinedSatuanPrice > 0) {
      clothingType = 'BIASA_SATUAN';
    }

    const safeWashMode: KiloanWashMode = isWashModeAvailable(tariffCatalog, washMode)
      ? washMode
      : 'COMPLETE';
    const safePackage: SpeedPackage =
      clothingType === 'SATUAN'
        ? resolveSafeSpeedPackage(tariffCatalog, 'COMPLETE', speedPackage)
        : resolveSafeSpeedPackage(tariffCatalog, safeWashMode, speedPackage);

    const laundryType: LaundryType =
      clothingType !== 'SATUAN' && safeWashMode === 'IRON_ONLY' ? 'KHUSUS' : safePackage;

    let additionalService: AdditionalService = 'TIDAK_ADA';
    if (clothingType !== 'SATUAN') {
      if (safeWashMode === 'IRON_ONLY') {
        additionalService = mapIroningAdditionalService(safePackage);
      } else if (hasTreatment && tariffCatalog.treatmentActive) {
        additionalService = 'TREATMENT';
      } else if (safeWashMode === 'WASH_ONLY') {
        additionalService = 'LAINNYA';
      }
    }

    const satuanParts = selectedSatuan.map(
      (entry) => `${entry.item.name} x${entry.quantity} (${formatRupiah(entry.item.price)})`
    );
    const satuanSummary = satuanParts.length > 0 ? `[Item Satuan: ${satuanParts.join(', ')}]` : '';

    const dryCleanParts = selectedDryClean.map(
      (entry) => `${entry.item.name} x${entry.quantity} (${formatRupiah(entry.item.price)})`
    );
    const dryCleanSummary =
      dryCleanParts.length > 0 ? `[Dry Clean: ${dryCleanParts.join(', ')}]` : '';

    const combinedNotes = [notes.trim(), satuanSummary, dryCleanSummary]
      .filter(Boolean)
      .join(' ')
      .slice(0, 500);

    const hasItemizedMetadata = selectedSatuan.length > 0 || selectedDryClean.length > 0;

    return {
      customer_name: customerName.trim(),
      customer_phone: normalizePhone(customerPhone),
      pickup_address: autofillMeta?.pickupAddress || null,
      order_source: autofillMeta ? 'WHATSAPP' : 'WALK_IN',
      clothing_type: clothingType,
      laundry_type: laundryType,
      additional_service: additionalService,
      weight_kg: clothingType === 'SATUAN' ? 0 : validWeightKg,
      satuan_price: pricing.combinedSatuanPrice,
      notes: combinedNotes || null,
      raw_whatsapp_text: autofillMeta?.rawWhatsappText || null,
      ai_intent_result: autofillMeta?.intent || null,
      ai_extracted_metadata: hasItemizedMetadata
        ? {
            satuan_items: serializeSelectedSatuanItems(selectedSatuan),
            dry_clean_items: serializeSelectedSatuanItems(selectedDryClean),
          }
        : null,
    };
  };

  const handleSubmit = async (): Promise<void> => {
    if (isSubmitting) return;

    const { errors, nextSatuanItemErrors, nextDryCleanItemErrors } = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setSatuanItemErrors(nextSatuanItemErrors);
      setDryCleanItemErrors(nextDryCleanItemErrors);
      scrollToFirstError(errors);
      pushToast('error', 'Periksa kembali form kasir', Object.values(errors)[0]);
      return;
    }

    if (serviceTab === 'KILOAN' && validWeightKg > 0) {
      setWeightInput(formatWeightId(validWeightKg));
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setFieldErrors({});
    setSatuanItemErrors({});
    setDryCleanItemErrors({});

    let activeOrder: CreatedOrderData | null = pendingPaymentOrder;
    let wasPaymentReplayed = false;
    let recordedPaymentStatus: 'PAID' | 'UNPAID' = 'UNPAID';
    let recordedAmountPaid = 0;
    let recordedAmountDue = 0;

    try {
      if (!activeOrder) {
        const orderPayload = buildOrderPayload();
        const orderResult = await createOrder(orderPayload);
        activeOrder = orderResult.data;
      }

      const authoritativeTotal =
        activeOrder.total_price > 0 ? activeOrder.total_price : pricing.totalPrice;
      recordedAmountDue = authoritativeTotal;

      if (paymentSchedule !== 'LATER') {
        const payableAmount =
          paymentSchedule === 'DP'
            ? Math.min(dpAmount, authoritativeTotal)
            : authoritativeTotal;
        const attemptSignature = `${activeOrder.id}|${paymentMethod}|${payableAmount}`;
        if (!paymentAttemptRef.current || paymentAttemptRef.current.signature !== attemptSignature) {
          paymentAttemptRef.current = {
            signature: attemptSignature,
            key: generatePaymentIdempotencyKey('pos'),
          };
        }

        const txNotes =
          paymentSchedule === 'DP'
            ? `DP awal saat penerimaan (${getPaymentMethodLabel(paymentMethod)})`
            : paymentMethod === 'CASH' && cashReceived > payableAmount
            ? `Tunai diterima ${formatRupiah(cashReceived)}, kembalian ${formatRupiah(
                cashReceived - payableAmount
              )}`
            : null;

        try {
          const txResult = await createTransaction(
            {
              order_id: activeOrder.id,
              payment_method: paymentMethod,
              amount: payableAmount,
              notes: txNotes,
            },
            { idempotencyKey: paymentAttemptRef.current.key }
          );
          wasPaymentReplayed = txResult.replayed;
          paymentAttemptRef.current = null;
          recordedPaymentStatus = txResult.data.order.payment_status;
          recordedAmountPaid = txResult.data.order.amount_paid;
          recordedAmountDue = txResult.data.order.amount_due;
        } catch (txErr: unknown) {
          setPendingPaymentOrder(activeOrder);
          const errObj = txErr as ApiErrorShape;
          if (errObj?.statusCode === 400 || errObj?.statusCode === 409 || errObj?.statusCode === 422) {
            paymentAttemptRef.current = null;
          }
          const msg =
            errObj?.message ||
            `Pesanan #${activeOrder.order_code} tersimpan, namun pencatatan pembayaran gagal.`;
          setSubmitError(msg);
          pushToast('error', 'Pembayaran gagal dicatat', msg);
          return;
        }
      }

      const finalTotal = authoritativeTotal;
      const finalPricePerKg = activeOrder.price_per_kg || pricing.pricePerKg;
      const finalRawKiloan =
        serviceTab === 'KILOAN' && validWeightKg > 0
          ? Math.round((Math.round(validWeightKg * 100) * finalPricePerKg) / 100)
          : 0;
      const finalAdditionalFee = activeOrder.additional_fee ?? pricing.additionalFee;
      const finalSubtotalRaw = finalRawKiloan + finalAdditionalFee + pricing.combinedSatuanPrice;
      const finalChange =
        paymentSchedule === 'FULL' && paymentMethod === 'CASH'
          ? Math.max(0, cashReceived - finalTotal)
          : 0;

      const finalEstimate = activeOrder.estimated_completion_at
        ? formatCompletionEstimate(new Date(activeOrder.estimated_completion_at), 0)
        : estimate;

      const receiptObj: SubmittedReceipt = {
        orderId: activeOrder.id,
        orderCode: activeOrder.order_code,
        trackingCode: activeOrder.tracking_code ?? null,
        customerName: customerName.trim(),
        customerPhone: normalizePhone(customerPhone),
        serviceTab,
        washModeLabel,
        packageLabel,
        weightKg: validWeightKg,
        pricePerKg: finalPricePerKg,
        rawKiloanPrice: finalRawKiloan,
        additionalFee: finalAdditionalFee,
        customSatuanPrice: 0,
        customDryCleanPrice: 0,
        selectedSatuan,
        selectedDryClean,
        subtotalRaw: finalSubtotalRaw,
        roundingDelta: finalTotal - finalSubtotalRaw,
        totalPrice: finalTotal,
        paymentStatus: recordedPaymentStatus,
        paymentMethod: paymentSchedule === 'LATER' ? null : paymentMethod,
        amountPaid: recordedAmountPaid,
        amountDue: recordedAmountDue,
        cashReceived:
          paymentSchedule === 'FULL' && paymentMethod === 'CASH'
            ? cashReceived
            : recordedAmountPaid,
        changeAmount: finalChange,
        estimateDateLabel: finalEstimate.dateLabel,
        estimateTimeLabel: finalEstimate.timeLabel,
        cashierName: activeOrder.cashier_name || user.name,
        notes: notes.trim(),
        createdAt: activeOrder.created_at,
      };

      saveOrderCashier(activeOrder.id, receiptObj.cashierName || user.name);
      saveOrderItems(activeOrder.id, { selectedSatuan, selectedDryClean });

      const satuanShortList = [
        ...selectedSatuan.map((s) => `${s.item.name} ×${s.quantity}`),
        ...selectedDryClean.map((s) => `Dry Clean ${s.item.name} ×${s.quantity}`),
      ].join(', ');

      const serviceSummary =
        serviceTab === 'KILOAN'
          ? `${packageLabel} · ${washModeLabel} · ${formatWeightId(validWeightKg)} kg${
              pricing.additionalFee > 0 ? ' + Treatment' : ''
            }${satuanShortList ? ` + ${satuanShortList}` : ''}`
          : `Satuan · ${satuanShortList}`;

      addOrder({
        id: activeOrder.id,
        orderCode: activeOrder.order_code,
        trackingCode: activeOrder.tracking_code ?? null,
        customerName: receiptObj.customerName,
        customerPhone: receiptObj.customerPhone,
        orderSource: autofillMeta ? 'WHATSAPP' : 'WALK_IN',
        serviceSummary,
        serviceTab,
        washModeLabel,
        packageLabel: `${packageLabel} (${activeTariffMap[speedPackage].durationLabel})`,
        weightKg: validWeightKg,
        pricePerKg: receiptObj.pricePerKg,
        rawKiloanPrice: finalRawKiloan,
        additionalFee: receiptObj.additionalFee,
        customSatuanPrice: 0,
        customDryCleanPrice: 0,
        selectedSatuan,
        selectedDryClean,
        subtotalRaw: finalSubtotalRaw,
        roundingDelta: receiptObj.roundingDelta,
        totalPrice: finalTotal,
        paymentStatus: receiptObj.paymentStatus,
        paymentMethod: receiptObj.paymentMethod,
        amountPaid: recordedAmountPaid,
        amountDue: recordedAmountDue,
        cashReceived: receiptObj.cashReceived,
        changeAmount: receiptObj.changeAmount,
        status: 'RECEIVED',
        createdAtLabel: `${dateInfo.shortDate} · ${dateInfo.timeWib.replace(' WIB', '')}`,
        estimateDateLabel: finalEstimate.dateLabel,
        estimateTimeLabel: finalEstimate.timeLabel,
        estimateShortLabel: `${finalEstimate.dateLabel.split(', ')[1] || finalEstimate.dateLabel} · ${finalEstimate.timeLabel.replace('pukul ', '').replace(' WIB', '')}`,
        cashierName: activeOrder.cashier_name || user.name,
        notes: notes.trim(),
      });

      setSubmittedReceipt(receiptObj);
      setPendingPaymentOrder(null);
      setOrderSequence((prev) => prev + 1);

      pushToast(
        'success',
        `Nota #${activeOrder.order_code} diterbitkan`,
        paymentSchedule === 'LATER'
          ? 'Pesanan tercatat sebagai Belum Lunas.'
          : paymentSchedule === 'DP'
          ? wasPaymentReplayed
            ? `DP ${formatRupiah(recordedAmountPaid)} (${getPaymentMethodLabel(paymentMethod)}) terkonfirmasi, sisa ${formatRupiah(recordedAmountDue)}.`
            : `DP ${formatRupiah(recordedAmountPaid)} (${getPaymentMethodLabel(paymentMethod)}) tercatat, sisa ${formatRupiah(recordedAmountDue)}.`
          : wasPaymentReplayed
          ? `Pembayaran ${getPaymentMethodLabel(paymentMethod)} sebesar ${formatRupiah(finalTotal)} terkonfirmasi (tanpa pencatatan ganda).`
          : `Pembayaran ${getPaymentMethodLabel(paymentMethod)} sebesar ${formatRupiah(finalTotal)} berhasil.`
      );
    } catch (err: unknown) {
      const apiErr = err as ApiErrorShape;
      const mappedErrors: PosFormErrors = {};

      if (Array.isArray(apiErr?.errors)) {
        for (const item of apiErr.errors) {
          if (item.field === 'customer_name' && item.message) {
            mappedErrors.customer_name = item.message;
          } else if (item.field === 'customer_phone' && item.message) {
            mappedErrors.customer_phone = item.message;
          } else if (item.field === 'weight_kg' && item.message) {
            mappedErrors.weight_kg = item.message;
          } else if (
            (item.field === 'satuan_price' || item.field?.startsWith('ai_extracted_metadata')) &&
            item.message
          ) {
            mappedErrors.satuan = item.message;
          }
        }
      }

      if (Object.keys(mappedErrors).length > 0) {
        setFieldErrors(mappedErrors);
        scrollToFirstError(mappedErrors);
      }

      const errorMessage =
        apiErr?.message ||
        'Gagal terhubung ke Backend Express Gateway. Pastikan server backend berjalan.';
      setSubmitError(errorMessage);
      pushToast('error', 'Gagal menyimpan transaksi', errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <AppShell
        pageTitle="Transaksi Baru"
        pageSubtitle={`${dateInfo.headerDate} · ${dateInfo.shiftLabel} · Kasir walk-in`}
        headerRight={
          <>
            <Badge variant="neutral" className="tabular-nums">
              Nota berikutnya: #{draftOrderCode}
            </Badge>
            <Button variant="secondary" size="sm" onClick={() => resetFormFields(true)}>
              <RotateCcw className="w-4 h-4 text-slate-600" />
              <span>Kosongkan form</span>
            </Button>
          </>
        }
        mobileHeaderRight={
          <button
            type="button"
            onClick={() => resetFormFields(true)}
            aria-label="Kosongkan form"
            title="Kosongkan form"
            className="w-9 h-9 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 active:scale-95 transition-all"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        }
      >
        {autofillMeta && (
          <div className="mb-5 rounded-xl border border-brand-200 bg-brand-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <Sparkles className="w-4 h-4 text-brand-600 shrink-0" />
              <span className="font-semibold text-brand-900">
                Autofill dari Parser WhatsApp ({autofillMeta.intent})
              </span>
              <Badge variant={autofillMeta.isFallback ? 'warning' : 'success'}>
                {autofillMeta.isFallback ? 'Fallback Lokal' : 'AI Live'}
              </Badge>
              {autofillMeta.needsManualReview && (
                <Badge variant="danger">Perlu Tinjauan Manual</Badge>
              )}
            </div>
            <button
              type="button"
              onClick={() => setAutofillMeta(null)}
              className="text-brand-700 font-semibold hover:underline"
            >
              Tutup info
            </button>
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="mb-5 flex flex-col justify-between gap-3 overflow-hidden rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 sm:flex-row sm:items-center"
          >
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold text-rose-900">
                  {pendingPaymentOrder
                    ? `Pesanan #${pendingPaymentOrder.order_code} tersimpan, pembayaran tertunda`
                    : 'Transaksi gagal dikirim ke server'}
                </p>
                <p className="mt-0.5 break-words [overflow-wrap:anywhere] text-xs text-rose-700">{submitError}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button variant="danger" size="sm" disabled={isSubmitting} onClick={handleSubmit}>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{pendingPaymentOrder ? 'Coba Bayar Lagi' : 'Coba Lagi'}</span>
              </Button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-4 lg:gap-6 items-start">
          <div className="flex flex-col gap-4 lg:gap-5 min-w-0">
            <CustomerCard
              customerName={customerName}
              customerPhone={customerPhone}
              nameError={fieldErrors.customer_name}
              phoneError={fieldErrors.customer_phone}
              onNameChange={(val) => {
                clearFieldError('customer_name');
                setCustomerName(val);
              }}
              onPhoneChange={(val) => {
                setCustomerPhone(val);
                setOrClearFieldError('customer_phone', validateIndonesianPhone08(val, 'live'));
              }}
              onPhoneBlur={() => {
                if (!customerPhone.trim()) return;
                setOrClearFieldError(
                  'customer_phone',
                  validateIndonesianPhone08(customerPhone, 'final')
                );
              }}
            />

            <ServiceSelectionCard
              serviceTab={serviceTab}
              washMode={washMode}
              speedPackage={speedPackage}
              weightInput={weightInput}
              weightError={fieldErrors.weight_kg}
              hasTreatment={hasTreatment}
              catalog={tariffCatalog}
              isLoadingTariffs={isLoadingTariffs}
              onServiceTabChange={(tab) => {
                clearFieldError('weight_kg');
                clearFieldError('satuan');
                setServiceTab(tab);
              }}
              onWashModeChange={(mode) => {
                if (mode !== 'COMPLETE') setHasTreatment(false);
                setWashMode(mode);
              }}
              onSpeedPackageChange={setSpeedPackage}
              onWeightInputChange={(raw) => {
                const sanitized = sanitizeWeightInput(raw);
                setWeightInput(sanitized);
                setOrClearFieldError('weight_kg', validateLaundryWeight(sanitized, 'live'));
              }}
              onWeightBlur={() => {
                if (!weightInput.trim()) return;
                const err = validateLaundryWeight(weightInput, 'final');
                setOrClearFieldError('weight_kg', err);
                if (!err) {
                  const rounded = parseWeightInput(weightInput);
                  if (Number.isFinite(rounded) && rounded > 0) {
                    setWeightInput(formatWeightId(rounded));
                  }
                }
              }}
              onHasTreatmentChange={setHasTreatment}
            />

            <SatuanItemsCard
              serviceTab={serviceTab}
              catalog={SATUAN_CATALOG}
              entries={satuanEntries}
              selectedItems={selectedSatuan}
              sectionSubtotal={pricing.satuanSubtotal}
              error={fieldErrors.satuan}
              itemErrors={satuanItemErrors}
              summaryTitle="Ringkasan nota"
              onEntryChange={handleSatuanEntryChange}
            />

            <SatuanItemsCard
              serviceTab={serviceTab}
              catalog={DRY_CLEAN_CATALOG}
              entries={dryCleanEntries}
              selectedItems={selectedDryClean}
              sectionSubtotal={pricing.dryCleanSubtotal}
              error={fieldErrors.satuan}
              itemErrors={dryCleanItemErrors}
              title="Dry Clean"
              subtitle="Harga diketik manual per item dry clean, sesuai bahan dan ukuran."
              summaryTitle="Ringkasan Dry Clean"
              sectionId="section-dry-clean"
              headingId="heading-dry-clean"
              onEntryChange={handleDryCleanEntryChange}
            />

            <NotesCard notes={notes} onNotesChange={setNotes} />
          </div>

          <OrderSummaryPayment
            draftOrderCode={draftOrderCode}
            serviceTab={serviceTab}
            washModeLabel={washModeLabel}
            packageLabel={packageLabel}
            weightKg={validWeightKg}
            isWeightOverLimit={isWeightOverLimit}
            selectedSatuan={selectedSatuan}
            customSatuanPrice={0}
            selectedDryClean={selectedDryClean}
            customDryCleanPrice={0}
            pricing={pricing}
            roundingRule={tariffCatalog.rounding}
            estimateDateLabel={estimate.dateLabel}
            estimateTimeLabel={estimate.timeLabel}
            paymentSchedule={paymentSchedule}
            paymentMethod={paymentMethod}
            cashInputText={cashInputText}
            cashReceived={cashReceived}
            cashError={paymentSchedule === 'FULL' ? fieldErrors.cash_received : undefined}
            dpAmount={dpAmount}
            dpInputText={dpInputText}
            dpError={paymentSchedule === 'DP' ? fieldErrors.cash_received : undefined}
            isSubmitting={isSubmitting}
            copiedReceipt={copiedReceipt}
            onPaymentScheduleChange={(schedule) => {
              clearFieldError('cash_received');
              setPaymentSchedule(schedule);
            }}
            onPaymentMethodChange={(method) => {
              clearFieldError('cash_received');
              setPaymentMethod(method);
            }}
            onCashInputChange={handleCashInputChange}
            onQuickCashSelect={handleQuickCashSelect}
            onDpInputChange={handleDpInputChange}
            onQuickDpSelect={handleQuickDpSelect}
            onSubmit={handleSubmit}
            onCopyReceipt={handleCopyDraftReceipt}
          />
        </div>
      </AppShell>

      <div className="no-print lg:hidden fixed bottom-[68px] inset-x-0 z-20 bg-white border-t border-slate-200 px-4 py-3 flex flex-col gap-2.5 shadow-[0_-4px_12px_rgba(15,23,42,0.06)]">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 min-w-0">
          <span className="text-[13px] text-slate-600 leading-[19.5px] shrink-0">
            {paymentSchedule === 'LATER'
              ? 'Total · Bayar nanti'
              : paymentSchedule === 'DP' && dpAmount > 0 && dpAmount < pricing.totalPrice
              ? `DP ${formatRupiah(dpAmount)} · Sisa ${formatRupiah(pricing.totalPrice - dpAmount)}`
              : paymentSchedule === 'DP'
              ? `DP · ${getPaymentMethodLabel(paymentMethod)}`
              : `Total · ${getPaymentMethodLabel(paymentMethod)}`}
          </span>
          <span
            className={
              formatRupiah(pricing.totalPrice).length > 13
                ? 'text-lg font-bold text-slate-900 leading-[26px] tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]'
                : 'text-[22px] font-bold text-slate-900 leading-[30px] tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]'
            }
          >
            {formatRupiah(pricing.totalPrice)}
          </span>
        </div>

        <Button
          variant="primary"
          size="lg"
          disabled={isSubmitting}
          onClick={handleSubmit}
          className="w-full"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Menyimpan Transaksi...</span>
            </>
          ) : (
            <>
              <ReceiptText className="w-5 h-5" />
              <span>Simpan &amp; Terbitkan Nota</span>
            </>
          )}
        </Button>
      </div>

      <OrderSuccessModal
        receipt={submittedReceipt}
        onNotifyCopied={() =>
          pushToast('success', 'Teks nota disalin', 'Siap ditempel ke chat WhatsApp.')
        }
        onCreateNewTransaction={() => {
          setSubmittedReceipt(null);
          resetFormFields(false);
        }}
      />
    </>
  );
}

export default CashierPosPage;
