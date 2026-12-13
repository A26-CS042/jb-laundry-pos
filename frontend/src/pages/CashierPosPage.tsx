import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertCircle, Loader2, ReceiptText, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { CustomerCard } from '../components/pos/CustomerCard';
import { ServiceSelectionCard } from '../components/pos/ServiceSelectionCard';
import { SatuanItemsCard } from '../components/pos/SatuanItemsCard';
import { NotesCard } from '../components/pos/NotesCard';
import { OrderSummaryPayment } from '../components/pos/OrderSummaryPayment';
import { OrderSuccessModal } from '../components/pos/OrderSuccessModal';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { useApp } from '../context/AppContext';
import {
  AdditionalService,
  AiParsedDraft,
  ClothingType,
  CreatedOrderData,
  CreateOrderPayload,
  CustomerPhoneChurnRiskData,
  KiloanWashMode,
  LaundryType,
  PaymentMethod,
  PosFieldErrorKey,
  PosFormErrors,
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
  isValidIndonesianPhone,
  MAX_LAUNDRY_WEIGHT_KG,
  normalizePhone,
  parseRupiahInput,
  parseWeightInput,
  validateIndonesianPhone08,
  validateLaundryWeight,
} from '../utils/format';
import {
  calculatePosPrice,
  DEFAULT_TARIFF_CATALOG,
  DRY_CLEAN_CATALOG,
  getTariffMapForMode,
  getWashModeLabel,
  SATUAN_CATALOG,
} from '../utils/pricing';
import {
  createOrder,
  createTransaction,
  fetchCustomerChurnRiskByPhone,
  fetchOrderCount,
  fetchTariffCatalog,
} from '../services/posApi';

interface ApiErrorShape {
  message?: string;
  status?: string;
  statusCode?: number;
  errors?: Array<{ field?: string; message?: string }> | null;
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

  // Data Pelanggan & Lookup Risiko Churn (CS042-123)
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerChurnProfile, setCustomerChurnProfile] =
    useState<CustomerPhoneChurnRiskData | null>(null);
  const [isCheckingCustomerChurn, setIsCheckingCustomerChurn] = useState<boolean>(false);

  // Layanan & Item Satuan
  const [serviceTab, setServiceTab] = useState<ServiceTab>('KILOAN');
  const [washMode, setWashMode] = useState<KiloanWashMode>('COMPLETE');
  const [speedPackage, setSpeedPackage] = useState<SpeedPackage>('REGULER');
  const [weightInput, setWeightInput] = useState<string>('');
  const [hasTreatment, setHasTreatment] = useState<boolean>(false);
  const [satuanQuantities, setSatuanQuantities] = useState<Record<string, number>>({});
  const [customSatuanPrice, setCustomSatuanPrice] = useState<number>(0);
  const [customSatuanText, setCustomSatuanText] = useState<string>('');
  const [dryCleanQuantities, setDryCleanQuantities] = useState<Record<string, number>>({});
  const [customDryCleanPrice, setCustomDryCleanPrice] = useState<number>(0);
  const [customDryCleanText, setCustomDryCleanText] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Pembayaran
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [cashReceived, setCashReceived] = useState<number>(0);
  const [cashInputText, setCashInputText] = useState<string>('');
  const [payOnPickup, setPayOnPickup] = useState<boolean>(false);

  // Katalog & State API
  const [tariffCatalog, setTariffCatalog] = useState<TariffCatalog>(DEFAULT_TARIFF_CATALOG);
  const [isLoadingTariffs, setIsLoadingTariffs] = useState<boolean>(true);
  const [orderCount, setOrderCount] = useState<number | null>(null);
  const [orderSequence, setOrderSequence] = useState<number>(() => orders.length + 1);
  const [sessionCustomers, setSessionCustomers] = useState<Record<string, number>>({});

  // State Interaksi & Feedback
  const [fieldErrors, setFieldErrors] = useState<PosFormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingPaymentOrder, setPendingPaymentOrder] = useState<CreatedOrderData | null>(null);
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
        setOrderCount(count);
        setOrderSequence(count + 1);
      }
    }
    loadInitialData();
    return () => {
      active = false;
    };
  }, []);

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
      const rawWeight = String(draft.estimatedWeightKg).replace('.', ',');
      setWeightInput(rawWeight);
      const weightErr = validateLaundryWeight(rawWeight, 'live');
      if (weightErr) {
        setFieldErrors((prev) => ({ ...prev, weight_kg: weightErr }));
      }
    }
    if (draft.satuanItems.length > 0) {
      const qtyMap: Record<string, number> = {};
      for (const s of draft.satuanItems) {
        qtyMap[s.itemId] = s.quantity;
      }
      setSatuanQuantities(qtyMap);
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

  const selectedSatuan: SelectedSatuanItem[] = useMemo(() => {
    return SATUAN_CATALOG.filter((item) => (satuanQuantities[item.id] ?? 0) > 0).map((item) => {
      const quantity = satuanQuantities[item.id] ?? 0;
      return {
        item,
        quantity,
        subtotal: quantity * item.price,
      };
    });
  }, [satuanQuantities]);

  const selectedDryClean: SelectedSatuanItem[] = useMemo(() => {
    return DRY_CLEAN_CATALOG.filter((item) => (dryCleanQuantities[item.id] ?? 0) > 0).map(
      (item) => {
        const quantity = dryCleanQuantities[item.id] ?? 0;
        return {
          item,
          quantity,
          subtotal: quantity * item.price,
        };
      }
    );
  }, [dryCleanQuantities]);

  const applyRounding = !payOnPickup && paymentMethod === 'CASH';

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
        customSatuanPrice,
        customDryCleanPrice,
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
      customSatuanPrice,
      customDryCleanPrice,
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

  const normalizedPhone = normalizePhone(customerPhone);
  const repeatOrderCount = normalizedPhone
    ? (sessionCustomers[normalizedPhone] ?? 0) +
      orders.filter((o) => normalizePhone(o.customerPhone) === normalizedPhone).length
    : 0;

  useEffect(() => {
    if (!isValidIndonesianPhone(normalizedPhone)) {
      setCustomerChurnProfile(null);
      setIsCheckingCustomerChurn(false);
      return;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      setIsCheckingCustomerChurn(true);
      fetchCustomerChurnRiskByPhone(normalizedPhone)
        .then((res) => {
          if (!active) return;
          setCustomerChurnProfile(res.data);
        })
        .catch(() => {
          if (!active) return;
          setCustomerChurnProfile(null);
        })
        .finally(() => {
          if (active) setIsCheckingCustomerChurn(false);
        });
    }, 450);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [normalizedPhone]);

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
      setCustomerChurnProfile(null);
      setIsCheckingCustomerChurn(false);
      setServiceTab('KILOAN');
      setWashMode('COMPLETE');
      setSpeedPackage('REGULER');
      setWeightInput('');
      setHasTreatment(false);
      setSatuanQuantities({});
      setCustomSatuanPrice(0);
      setCustomSatuanText('');
      setDryCleanQuantities({});
      setCustomDryCleanPrice(0);
      setCustomDryCleanText('');
      setNotes('');
      setPaymentMethod('CASH');
      setCashReceived(0);
      setCashInputText('');
      setPayOnPickup(false);
      setFieldErrors({});
      setSubmitError(null);
      setPendingPaymentOrder(null);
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

  const handleCustomSatuanChange = (raw: string): void => {
    clearFieldError('satuan');
    const numeric = parseRupiahInput(raw);
    setCustomSatuanPrice(numeric);
    setCustomSatuanText(numeric > 0 ? formatRupiah(numeric) : '');
  };

  const handleSatuanQtyChange = (itemId: string, nextQty: number): void => {
    clearFieldError('satuan');
    setSatuanQuantities((prev) => ({
      ...prev,
      [itemId]: Math.max(0, nextQty),
    }));
  };

  const handleCustomDryCleanChange = (raw: string): void => {
    clearFieldError('satuan');
    const numeric = parseRupiahInput(raw);
    setCustomDryCleanPrice(numeric);
    setCustomDryCleanText(numeric > 0 ? formatRupiah(numeric) : '');
  };

  const handleDryCleanQtyChange = (itemId: string, nextQty: number): void => {
    clearFieldError('satuan');
    setDryCleanQuantities((prev) => ({
      ...prev,
      [itemId]: Math.max(0, nextQty),
    }));
  };

  const validateForm = (): PosFormErrors => {
    const errors: PosFormErrors = {};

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
    } else if (
      selectedSatuan.length === 0 &&
      customSatuanPrice <= 0 &&
      selectedDryClean.length === 0 &&
      customDryCleanPrice <= 0
    ) {
      errors.satuan =
        'Pilih minimal 1 item satuan/dry clean atau isi nominal manual sebelum menerbitkan nota.';
    }

    if (!payOnPickup && paymentMethod === 'CASH') {
      if (pricing.totalPrice <= 0) {
        errors.general = 'Total tagihan harus lebih dari Rp0.';
      } else if (cashReceived < pricing.totalPrice) {
        errors.cash_received = `Uang diterima kurang ${formatRupiah(
          pricing.totalPrice - cashReceived
        )} dari total tagihan.`;
      }
    }

    return errors;
  };

  const scrollToFirstError = (errors: PosFormErrors): void => {
    const idMap: Array<[PosFieldErrorKey, string]> = [
      ['customer_name', 'customer-name'],
      ['customer_phone', 'customer-phone'],
      ['weight_kg', 'weight-kg'],
      ['satuan', 'section-item-satuan'],
      ['cash_received', 'cash-received'],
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
      customerName: customerName || 'Pelanggan Walk-in',
      serviceTab,
      washModeLabel,
      packageLabel,
      weightKg: validWeightKg,
      pricePerKg: pricing.pricePerKg,
      rawKiloanPrice: pricing.rawKiloanPrice,
      additionalFee: pricing.additionalFee,
      customSatuanPrice,
      customDryCleanPrice,
      selectedSatuan,
      selectedDryClean,
      subtotalRaw: pricing.subtotalRaw,
      roundingDelta: pricing.roundingDelta,
      totalPrice: pricing.totalPrice,
      paymentStatus: payOnPickup ? 'UNPAID' : 'PAID',
      paymentMethod: payOnPickup ? null : paymentMethod,
      cashReceived: paymentMethod === 'CASH' ? cashReceived : undefined,
      changeAmount:
        paymentMethod === 'CASH' ? Math.max(0, cashReceived - pricing.totalPrice) : undefined,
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

    const laundryType: LaundryType =
      serviceTab === 'KILOAN' && washMode === 'IRON_ONLY' ? 'KHUSUS' : speedPackage;

    let additionalService: AdditionalService = 'TIDAK_ADA';
    if (serviceTab === 'KILOAN') {
      if (washMode === 'IRON_ONLY') {
        additionalService = mapIroningAdditionalService(speedPackage);
      } else if (hasTreatment) {
        additionalService = 'TREATMENT';
      } else if (washMode === 'WASH_ONLY') {
        additionalService = 'LAINNYA';
      }
    }

    const satuanParts = selectedSatuan.map((entry) => `${entry.item.name} x${entry.quantity}`);
    if (customSatuanPrice > 0) {
      satuanParts.push(`Manual ${formatRupiah(customSatuanPrice)}`);
    }
    const satuanSummary = satuanParts.length > 0 ? `[Item Satuan: ${satuanParts.join(', ')}]` : '';

    const dryCleanParts = selectedDryClean.map((entry) => `${entry.item.name} x${entry.quantity}`);
    if (customDryCleanPrice > 0) {
      dryCleanParts.push(`Manual ${formatRupiah(customDryCleanPrice)}`);
    }
    const dryCleanSummary =
      dryCleanParts.length > 0 ? `[Dry Clean: ${dryCleanParts.join(', ')}]` : '';

    const combinedNotes = [notes.trim(), satuanSummary, dryCleanSummary]
      .filter(Boolean)
      .join(' ')
      .slice(0, 500);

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
    };
  };

  const handleSubmit = async (): Promise<void> => {
    if (isSubmitting) return;

    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      scrollToFirstError(errors);
      pushToast('error', 'Periksa kembali form kasir', Object.values(errors)[0]);
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setFieldErrors({});

    let activeOrder: CreatedOrderData | null = pendingPaymentOrder;

    try {
      if (!activeOrder) {
        const orderPayload = buildOrderPayload();
        const orderResult = await createOrder(orderPayload);
        activeOrder = orderResult.data;
      }

      if (!payOnPickup) {
        const payableTotal = pricing.totalPrice > 0 ? pricing.totalPrice : activeOrder.total_price;
        try {
          await createTransaction({
            order_id: activeOrder.id,
            payment_method: paymentMethod,
            amount: payableTotal,
            notes:
              paymentMethod === 'CASH' && cashReceived > payableTotal
                ? `Tunai diterima ${formatRupiah(cashReceived)}, kembalian ${formatRupiah(
                    cashReceived - payableTotal
                  )}`
                : null,
          });
        } catch (txErr: unknown) {
          setPendingPaymentOrder(activeOrder);
          const errObj = txErr as ApiErrorShape;
          const msg =
            errObj?.message ||
            `Pesanan #${activeOrder.order_code} tersimpan, namun pencatatan pembayaran gagal.`;
          setSubmitError(msg);
          pushToast('error', 'Pembayaran gagal dicatat', msg);
          return;
        }
      }

      const finalTotal = pricing.totalPrice > 0 ? pricing.totalPrice : activeOrder.total_price;
      const finalChange =
        !payOnPickup && paymentMethod === 'CASH'
          ? Math.max(0, cashReceived - finalTotal)
          : 0;

      const finalEstimate = activeOrder.estimated_completion_at
        ? formatCompletionEstimate(new Date(activeOrder.estimated_completion_at), 0)
        : estimate;

      const receiptObj: SubmittedReceipt = {
        orderId: activeOrder.id,
        orderCode: activeOrder.order_code,
        customerName: customerName.trim(),
        customerPhone: normalizePhone(customerPhone),
        serviceTab,
        washModeLabel,
        packageLabel,
        weightKg: validWeightKg,
        pricePerKg: activeOrder.price_per_kg || pricing.pricePerKg,
        rawKiloanPrice: pricing.rawKiloanPrice,
        additionalFee: activeOrder.additional_fee ?? pricing.additionalFee,
        customSatuanPrice,
        customDryCleanPrice,
        selectedSatuan,
        selectedDryClean,
        subtotalRaw: pricing.subtotalRaw,
        roundingDelta: finalTotal - pricing.subtotalRaw,
        totalPrice: finalTotal,
        paymentStatus: payOnPickup ? 'UNPAID' : 'PAID',
        paymentMethod: payOnPickup ? null : paymentMethod,
        cashReceived: !payOnPickup && paymentMethod === 'CASH' ? cashReceived : 0,
        changeAmount: finalChange,
        estimateDateLabel: finalEstimate.dateLabel,
        estimateTimeLabel: finalEstimate.timeLabel,
        notes: notes.trim(),
        createdAt: activeOrder.created_at,
      };

      const satuanShortList = [
        ...selectedSatuan.map((s) => `${s.item.name} ×${s.quantity}`),
        ...(customSatuanPrice > 0 ? ['Satuan Manual'] : []),
        ...selectedDryClean.map((s) => `Dry Clean ${s.item.name} ×${s.quantity}`),
        ...(customDryCleanPrice > 0 ? ['Dry Clean Manual'] : []),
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
        customerName: receiptObj.customerName,
        customerPhone: receiptObj.customerPhone,
        orderSource: 'WALK_IN',
        serviceSummary,
        serviceTab,
        washModeLabel,
        packageLabel: `${packageLabel} (${activeTariffMap[speedPackage].durationLabel})`,
        weightKg: validWeightKg,
        pricePerKg: receiptObj.pricePerKg,
        rawKiloanPrice: pricing.rawKiloanPrice,
        additionalFee: receiptObj.additionalFee,
        customSatuanPrice,
        customDryCleanPrice,
        selectedSatuan,
        selectedDryClean,
        subtotalRaw: pricing.subtotalRaw,
        roundingDelta: receiptObj.roundingDelta,
        totalPrice: finalTotal,
        paymentStatus: receiptObj.paymentStatus,
        paymentMethod: receiptObj.paymentMethod,
        cashReceived: receiptObj.cashReceived,
        changeAmount: receiptObj.changeAmount,
        status: 'RECEIVED',
        createdAtLabel: `${dateInfo.shortDate} · ${dateInfo.timeWib.replace(' WIB', '')}`,
        estimateDateLabel: finalEstimate.dateLabel,
        estimateTimeLabel: finalEstimate.timeLabel,
        estimateShortLabel: `${finalEstimate.dateLabel.split(', ')[1] || finalEstimate.dateLabel} · ${finalEstimate.timeLabel.replace('pukul ', '').replace(' WIB', '')}`,
        cashierName: user.name,
        notes: notes.trim(),
      });

      setSubmittedReceipt(receiptObj);
      setPendingPaymentOrder(null);
      setOrderSequence((prev) => prev + 1);
      setOrderCount((prev) => (prev !== null ? prev + 1 : 1));
      if (normalizedPhone) {
        setSessionCustomers((prev) => ({
          ...prev,
          [normalizedPhone]: (prev[normalizedPhone] ?? 0) + 1,
        }));
      }

      pushToast(
        'success',
        `Nota #${activeOrder.order_code} diterbitkan`,
        payOnPickup
          ? 'Pesanan tercatat sebagai Belum Lunas.'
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
          } else if (item.field === 'satuan_price' && item.message) {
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
            className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-rose-900">
                  {pendingPaymentOrder
                    ? `Pesanan #${pendingPaymentOrder.order_code} tersimpan, pembayaran tertunda`
                    : 'Transaksi gagal dikirim ke server'}
                </p>
                <p className="text-xs text-rose-700 mt-0.5">{submitError}</p>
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
              repeatOrderCount={repeatOrderCount}
              customerChurnProfile={customerChurnProfile}
              isCheckingCustomer={isCheckingCustomerChurn}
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
              onApplySuggestedName={(name) => {
                clearFieldError('customer_name');
                setCustomerName(name);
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
                if (mode === 'IRON_ONLY') setHasTreatment(false);
                setWashMode(mode);
              }}
              onSpeedPackageChange={setSpeedPackage}
              onWeightInputChange={(raw) => {
                setWeightInput(raw);
                setOrClearFieldError('weight_kg', validateLaundryWeight(raw, 'live'));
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
              quantities={satuanQuantities}
              customSatuanText={customSatuanText}
              customSatuanPrice={customSatuanPrice}
              error={fieldErrors.satuan}
              onQuantityChange={handleSatuanQtyChange}
              onCustomSatuanChange={handleCustomSatuanChange}
            />

            <SatuanItemsCard
              serviceTab={serviceTab}
              catalog={DRY_CLEAN_CATALOG}
              quantities={dryCleanQuantities}
              customSatuanText={customDryCleanText}
              customSatuanPrice={customDryCleanPrice}
              error={fieldErrors.satuan}
              title="Dry Clean"
              sectionId="section-dry-clean"
              headingId="heading-dry-clean"
              customInputId="custom-dry-clean-price"
              customLabel="Nominal dry clean lainnya / manual (opsional)"
              customHelperText="Untuk item dry clean di luar daftar (gaun pengantin, jas khusus, dll.)."
              onQuantityChange={handleDryCleanQtyChange}
              onCustomSatuanChange={handleCustomDryCleanChange}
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
            customSatuanPrice={customSatuanPrice}
            selectedDryClean={selectedDryClean}
            customDryCleanPrice={customDryCleanPrice}
            pricing={pricing}
            roundingRule={tariffCatalog.rounding}
            estimateDateLabel={estimate.dateLabel}
            estimateTimeLabel={estimate.timeLabel}
            estimateWindowRange={estimate.windowRange}
            orderCount={orderCount ?? orders.length}
            paymentMethod={paymentMethod}
            cashInputText={cashInputText}
            cashReceived={cashReceived}
            cashError={fieldErrors.cash_received}
            payOnPickup={payOnPickup}
            isSubmitting={isSubmitting}
            copiedReceipt={copiedReceipt}
            onPaymentMethodChange={(method) => {
              clearFieldError('cash_received');
              setPaymentMethod(method);
            }}
            onCashInputChange={handleCashInputChange}
            onQuickCashSelect={handleQuickCashSelect}
            onPayOnPickupChange={(checked) => {
              clearFieldError('cash_received');
              setPayOnPickup(checked);
            }}
            onSubmit={handleSubmit}
            onCopyReceipt={handleCopyDraftReceipt}
          />
        </div>
      </AppShell>

      <div className="no-print lg:hidden fixed bottom-[68px] inset-x-0 z-20 bg-white border-t border-slate-200 px-4 py-3 flex flex-col gap-2.5 shadow-[0_-4px_12px_rgba(15,23,42,0.06)]">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 min-w-0">
          <span className="text-[13px] text-slate-600 leading-[19.5px] shrink-0">
            Total · {payOnPickup ? 'Bayar nanti' : getPaymentMethodLabel(paymentMethod)}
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
