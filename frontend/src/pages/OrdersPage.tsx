import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { BadgeVariant } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Checkbox } from '../components/ui/checkbox';
import { Drawer } from '../components/ui/drawer';
import { Input } from '../components/ui/input';
import { RowMenu } from '../components/ui/row-menu';
import { Segmented } from '../components/ui/segmented';
import { Skeleton, SkeletonRegion } from '../components/ui/skeleton';
import { PaymentLabel, StatusDot } from '../components/ui/status';
import { cn } from '../lib/utils';
import { mapBackendOrderToRecord, useApp } from '../context/AppContext';
import { ApiErrorShape } from '../lib/axios';
import {
  BackendOrderStatus,
  FetchOrdersParams,
  OrderRecord,
  PaymentMethod,
  TransactionLedgerItem,
} from '../types/pos';
import {
  createTransaction,
  fetchOrderDetail,
  fetchOrdersWithMeta,
  fetchTransactionsLedger,
  updateOrderStatusApi,
} from '../services/posApi';
import { formatRupiah, getPaymentMethodLabel, parseRupiahInput, toWhatsAppLink } from '../utils/format';
import { backendStatusMeta } from '../utils/orderStatus';
import { formatPaidAtWib, generatePaymentIdempotencyKey, getWibTodayIso, shiftIsoDate } from '../utils/transactions';
import { isValidUuid, openWhatsAppDraft } from '../utils/waDraftLauncher';

const STATUS_TABS = [
  { key: 'ALL', label: 'Semua' },
  { key: 'RECEIVED', label: 'Diterima' },
  { key: 'PROCESSING', label: 'Sedang Dicuci' },
  { key: 'READY', label: 'Siap Diambil / Diantar' },
  { key: 'COMPLETED', label: 'Selesai' },
  { key: 'CANCELLED', label: 'Dibatalkan' },
] as const;

const PAYMENT_OPTIONS = [
  { value: 'ALL', label: 'Semua' },
  { value: 'PAID', label: 'Lunas' },
  { value: 'UNPAID', label: 'Belum lunas' },
] as const;

const METHOD_OPTIONS = [
  { value: 'CASH', label: 'Tunai' },
  { value: 'QRIS', label: 'QRIS' },
  { value: 'BCA_TRANSFER', label: 'Transfer BCA' },
] as const;

const PAYMENT_MODE_OPTIONS = [
  { value: 'FULL', label: 'Bayar lunas' },
  { value: 'PARTIAL', label: 'Cicilan / DP' },
] as const;

type PaymentMode = 'FULL' | 'PARTIAL';

const SELECT_CLASS =
  'h-10 w-full min-w-0 rounded-full sm:w-auto border border-field bg-white pl-3.5 pr-8 text-[13px] font-semibold text-ink-2 transition-[border-color] duration-150 ease-out hover:border-ink-3 focus-visible:border-brand-600';

type StatusTab = 'ALL' | BackendOrderStatus;
type PaymentFilter = 'ALL' | 'PAID' | 'UNPAID';
type SourceFilter = 'ALL' | 'WALK_IN' | 'WHATSAPP';
type DatePreset = 'ALL' | 'TODAY' | '7D' | '30D' | 'CUSTOM';
type SortKey = 'created_desc' | 'created_asc' | 'estimate_asc' | 'total_desc';

const PAGE_SIZE = 10;

const ALL_ORDER_STATUSES: readonly BackendOrderStatus[] = [
  'RECEIVED',
  'PROCESSING',
  'READY',
  'COMPLETED',
  'CANCELLED',
];

const ORDER_STATUS_TRANSITIONS: Record<BackendOrderStatus, readonly BackendOrderStatus[]> = {
  RECEIVED: ['PROCESSING', 'READY', 'CANCELLED'],
  PROCESSING: ['RECEIVED', 'READY', 'COMPLETED', 'CANCELLED'],
  READY: ['PROCESSING', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

const BACKEND_STATUS_META: Record<
  BackendOrderStatus,
  { label: string; variant: BadgeVariant }
> = {
  RECEIVED: { label: 'Diterima', variant: 'neutral' },
  PROCESSING: { label: 'Sedang Dicuci', variant: 'warning' },
  READY: { label: 'Siap Diambil / Diantar', variant: 'info' },
  COMPLETED: { label: 'Selesai', variant: 'success' },
  CANCELLED: { label: 'Dibatalkan', variant: 'danger' },
};

function getStatusLabelForOrder(
  order: Pick<OrderRecord, 'orderSource'>,
  status: BackendOrderStatus
): string {
  if (status === 'READY') {
    return order.orderSource === 'WHATSAPP' ? 'Siap Diantar' : 'Siap Diambil';
  }
  return BACKEND_STATUS_META[status].label;
}

function getBackendStatus(order: OrderRecord): BackendOrderStatus {
  if (order.backendStatus) return order.backendStatus;
  if (order.status === 'WASHING' || order.status === 'IRONING') return 'PROCESSING';
  if (order.status === 'READY_PICKUP' || order.status === 'READY_DELIVERY') return 'READY';
  if (order.status === 'COMPLETED') return 'COMPLETED';
  if (order.status === 'CANCELLED') return 'CANCELLED';
  return 'RECEIVED';
}

function getStatusBadgeForOrder(order: OrderRecord): { label: string; variant: BadgeVariant } {
  const status = getBackendStatus(order);
  return {
    label: getStatusLabelForOrder(order, status),
    variant: BACKEND_STATUS_META[status].variant,
  };
}

function isUndoTransition(current: BackendOrderStatus, next: BackendOrderStatus): boolean {
  return (
    (current === 'PROCESSING' && next === 'RECEIVED') ||
    (current === 'READY' && next === 'PROCESSING')
  );
}

export function OrdersPage(): JSX.Element {
  const [searchParams] = useSearchParams();
  const { user, syncOrderRecord, refreshOrders, pushToast } = useApp();
  const isOwner = user.role === 'OWNER';

  const [searchInput, setSearchInput] = useState<string>(() => searchParams.get('q') ?? '');
  const [debouncedQuery, setDebouncedQuery] = useState<string>(() => (searchParams.get('q') ?? '').trim());
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>(() =>
    searchParams.get('payment') === 'UNPAID' ? 'UNPAID' : 'ALL'
  );
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL');
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [customFrom, setCustomFrom] = useState<string>(() => shiftIsoDate(getWibTodayIso(), -6));
  const [customTo, setCustomTo] = useState<string>(() => getWibTodayIso());
  const [sortKey, setSortKey] = useState<SortKey>('created_desc');
  const [page, setPage] = useState<number>(1);

  const [items, setItems] = useState<OrderRecord[]>([]);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [listError, setListError] = useState<{ statusCode: number; message: string } | null>(null);

  // Modal Ubah Status & Pelunasan / Cicilan
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const [modalStatus, setModalStatus] = useState<BackendOrderStatus>('READY');
  const [statusReason, setStatusReason] = useState<string>('');
  const [allowUnpaidCompletion, setAllowUnpaidCompletion] = useState<boolean>(false);
  const [markPaidInModal, setMarkPaidInModal] = useState<boolean>(false);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('FULL');
  const [partialAmount, setPartialAmount] = useState<number>(0);
  const [partialAmountText, setPartialAmountText] = useState<string>('');
  const [paymentNotes, setPaymentNotes] = useState<string>('');
  const [modalPaymentMethod, setModalPaymentMethod] = useState<PaymentMethod>('CASH');
  const [sendStatusWa, setSendStatusWa] = useState<boolean>(false);
  const [isSavingModal, setIsSavingModal] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalFieldErrors, setModalFieldErrors] = useState<Record<string, string>>({});
  const [modalCanRetry, setModalCanRetry] = useState<boolean>(false);
  const paymentAttemptRef = useRef<{ signature: string; key: string } | null>(null);

  // Riwayat transaksi per pesanan di Drawer
  const [orderTransactions, setOrderTransactions] = useState<TransactionLedgerItem[]>([]);
  const [isLoadingOrderTx, setIsLoadingOrderTx] = useState<boolean>(false);
  const [orderTxError, setOrderTxError] = useState<string | null>(null);

  // Debounce pencarian `q` (kode nota termasuk #JBL-..., nama, nomor HP lintas format)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const queryParams = useMemo((): FetchOrdersParams => {
    const params: FetchOrdersParams = {
      page,
      limit: PAGE_SIZE,
    };
    if (statusTab !== 'ALL') params.order_status = statusTab;
    if (paymentFilter !== 'ALL') params.payment_status = paymentFilter;
    if (sourceFilter !== 'ALL') params.order_source = sourceFilter;
    if (debouncedQuery) params.q = debouncedQuery;

    if (datePreset === 'TODAY') {
      const today = getWibTodayIso();
      params.from = today;
      params.to = today;
    } else if (datePreset === '7D') {
      const today = getWibTodayIso();
      params.from = shiftIsoDate(today, -6);
      params.to = today;
    } else if (datePreset === '30D') {
      const today = getWibTodayIso();
      params.from = shiftIsoDate(today, -29);
      params.to = today;
    } else if (datePreset === 'CUSTOM' && customFrom && customTo && customFrom <= customTo) {
      params.from = customFrom;
      params.to = customTo;
    }

    if (sortKey === 'created_asc') {
      params.sort_by = 'created_at';
      params.sort_order = 'asc';
    } else if (sortKey === 'estimate_asc') {
      params.sort_by = 'estimated_completion_at';
      params.sort_order = 'asc';
    } else if (sortKey === 'total_desc') {
      params.sort_by = 'total_price';
      params.sort_order = 'desc';
    } else {
      params.sort_by = 'created_at';
      params.sort_order = 'desc';
    }

    return params;
  }, [
    page,
    statusTab,
    paymentFilter,
    sourceFilter,
    debouncedQuery,
    datePreset,
    customFrom,
    customTo,
    sortKey,
  ]);

  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    setListError(null);
    try {
      const result = await fetchOrdersWithMeta(queryParams);
      setItems(result.items.map(mapBackendOrderToRecord));
      setTotalItems(result.meta.total);
      setTotalPages(Math.max(1, result.meta.total_pages));
    } catch (err: unknown) {
      const apiErr = err as ApiErrorShape;
      if (apiErr?.statusCode === 401) return; // ditangani global redirect ke /login
      setListError({
        statusCode: apiErr?.statusCode ?? 503,
        message: apiErr?.message || 'Gagal memuat daftar pesanan dari server.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [queryParams]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const loadOrderTransactions = useCallback(async (orderId: string) => {
    setIsLoadingOrderTx(true);
    setOrderTxError(null);
    try {
      const res = await fetchTransactionsLedger({
        order_id: orderId,
        include_cancelled: true,
        page: 1,
        limit: 50,
      });
      setOrderTransactions(res.items);
    } catch (err: unknown) {
      const apiErr = err as ApiErrorShape;
      if (apiErr?.statusCode === 401) return;
      setOrderTxError(apiErr?.message || 'Gagal memuat riwayat pembayaran pesanan.');
    } finally {
      setIsLoadingOrderTx(false);
    }
  }, []);

  useEffect(() => {
    if (!editingOrder?.id) {
      setOrderTransactions([]);
      setOrderTxError(null);
      setIsLoadingOrderTx(false);
      return;
    }

    let active = true;
    setIsLoadingOrderTx(true);
    setOrderTxError(null);

    fetchTransactionsLedger({
      order_id: editingOrder.id,
      include_cancelled: true,
      page: 1,
      limit: 50,
    })
      .then((res) => {
        if (!active) return;
        setOrderTransactions(res.items);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const apiErr = err as ApiErrorShape;
        if (apiErr?.statusCode === 401) return;
        setOrderTxError(apiErr?.message || 'Gagal memuat riwayat pembayaran pesanan.');
      })
      .finally(() => {
        if (active) setIsLoadingOrderTx(false);
      });

    return () => {
      active = false;
    };
  }, [editingOrder?.id]);

  const openStatusModal = (order: OrderRecord): void => {
    const current = getBackendStatus(order);
    const currentIdx = ALL_ORDER_STATUSES.indexOf(current);
    const allowed = ORDER_STATUS_TRANSITIONS[current];
    const defaultNext =
      allowed.find((s) => s !== 'CANCELLED' && ALL_ORDER_STATUSES.indexOf(s) > currentIdx) ??
      current;

    setEditingOrder(order);
    setModalStatus(defaultNext);
    setStatusReason(order.statusReason || '');
    setAllowUnpaidCompletion(false);
    setMarkPaidInModal(false);
    setPaymentMode('FULL');
    setPartialAmount(0);
    setPartialAmountText('');
    setPaymentNotes('');
    setModalPaymentMethod('CASH');
    setSendStatusWa(defaultNext === 'READY');
    setModalError(null);
    setModalFieldErrors({});
    setModalCanRetry(false);
    paymentAttemptRef.current = null;
  };

  const buildStatusWaText = (
    order: OrderRecord,
    targetStatus: BackendOrderStatus,
    isPaidNow: boolean
  ): string => {
    const receiptLink = `${window.location.origin}/nota/${order.id}`;
    const trackingPart = order.trackingCode ? ` (Kode Lacak: ${order.trackingCode})` : '';
    const paymentText = isPaidNow ? 'Lunas' : `Belum Lunas (${formatRupiah(order.amountDue ?? order.totalPrice)})`;
    if (targetStatus === 'READY') {
      return `Halo Kak ${order.customerName}, cucian Anda dengan nota #${order.orderCode}${trackingPart} sudah ${
        order.orderSource === 'WHATSAPP' ? 'siap diantar' : 'siap diambil di JB Laundry'
      }. Total tagihan: ${formatRupiah(order.totalPrice)} (${paymentText}).\nNota digital: ${receiptLink}`;
    }
    if (targetStatus === 'COMPLETED') {
      return `Halo Kak ${order.customerName}, pesanan #${order.orderCode}${trackingPart} telah selesai (${paymentText}). Terima kasih sudah menggunakan JB Laundry!\nNota digital: ${receiptLink}`;
    }
    if (targetStatus === 'CANCELLED') {
      return `Halo Kak ${order.customerName}, pesanan #${order.orderCode}${trackingPart} telah dibatalkan${
        statusReason.trim() ? ` (${statusReason.trim()})` : ''
      }. Hubungi kami bila ada pertanyaan.`;
    }
    return `Halo Kak ${order.customerName}, status cucian #${order.orderCode}${trackingPart} saat ini: ${
      getStatusLabelForOrder(order, targetStatus)
    }. Total: ${formatRupiah(order.totalPrice)} (${paymentText}).\nNota digital: ${receiptLink}`;
  };

  const resolveOrderDraftContext = (
    status: BackendOrderStatus
  ): 'ORDER_CONFIRMATION' | 'READY_PICKUP' | null => {
    if (status === 'CANCELLED') return null;
    if (status === 'READY') return 'READY_PICKUP';
    return 'ORDER_CONFIRMATION';
  };

  const handleSendOrderWhatsApp = async (
    order: OrderRecord,
    explicitContext?: 'ORDER_CONFIRMATION' | 'READY_PICKUP' | 'PAYMENT_REMINDER',
    preOpenedWindow?: Window | null
  ): Promise<void> => {
    const status = getBackendStatus(order);
    const fallbackMessage = buildStatusWaText(order, status, order.paymentStatus === 'PAID');
    const context = explicitContext ?? resolveOrderDraftContext(status);

    if (!context || !isValidUuid(order.id)) {
      const url = toWhatsAppLink(order.customerPhone, fallbackMessage);
      if (preOpenedWindow && !preOpenedWindow.closed) {
        preOpenedWindow.location.href = url;
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      return;
    }

    const result = await openWhatsAppDraft({
      request: {
        context,
        order_id: order.id,
      },
      fallbackPhone: order.customerPhone,
      fallbackMessage,
      preOpenedWindow,
    });

    if (result.popupBlocked) {
      try {
        await navigator.clipboard.writeText(result.draftText);
        pushToast(
          'info',
          'Popup WhatsApp diblokir browser',
          'Teks pesan WhatsApp sudah disalin ke clipboard.'
        );
      } catch {
        pushToast('info', 'Popup WhatsApp diblokir browser', 'Izinkan popup untuk membuka WhatsApp.');
      }
    }
  };

  const handleSaveStatusModal = async (): Promise<void> => {
    if (!editingOrder || isSavingModal) return;

    const currentStatus = getBackendStatus(editingOrder);
    const amountPaidBefore = editingOrder.amountPaid ?? 0;
    const amountDue = editingOrder.amountDue ?? Math.max(0, editingOrder.totalPrice - amountPaidBefore);
    const shouldRecordPayment =
      markPaidInModal && editingOrder.paymentStatus === 'UNPAID' && amountDue > 0 && modalStatus !== 'CANCELLED';
    const paymentAmountToRecord =
      shouldRecordPayment && paymentMode === 'PARTIAL' ? partialAmount : amountDue;
    const shouldChangeStatus = modalStatus !== currentStatus;

    if (!shouldRecordPayment && !shouldChangeStatus) {
      pushToast('info', 'Tidak ada perubahan', 'Pilih status baru atau centang pembayaran terlebih dahulu.');
      return;
    }

    if (shouldRecordPayment && paymentMode === 'PARTIAL') {
      if (paymentAmountToRecord <= 0) {
        setModalFieldErrors({ amount: 'Nominal cicilan harus lebih dari Rp0.' });
        setModalError('Masukkan nominal cicilan yang valid sebelum menyimpan.');
        return;
      }
      if (paymentAmountToRecord > amountDue) {
        setModalFieldErrors({
          amount: `Nominal cicilan tidak boleh melebihi sisa tagihan (${formatRupiah(amountDue)}).`,
        });
        setModalError('Nominal cicilan melebihi sisa tagihan pesanan.');
        return;
      }
    }

    setIsSavingModal(true);
    setModalError(null);
    setModalFieldErrors({});
    setModalCanRetry(false);

    let latestOrder: OrderRecord = editingOrder;
    let isPaidAfterSave = editingOrder.paymentStatus === 'PAID';
    let wasPaymentReplayed = false;

    try {
      // 1. Catat pembayaran / cicilan nyata lewat POST /api/v1/transactions terlebih dahulu bila dicentang
      if (shouldRecordPayment) {
        const attemptSignature = `${editingOrder.id}|${modalPaymentMethod}|${paymentAmountToRecord}`;
        if (!paymentAttemptRef.current || paymentAttemptRef.current.signature !== attemptSignature) {
          paymentAttemptRef.current = {
            signature: attemptSignature,
            key: generatePaymentIdempotencyKey('ord'),
          };
        }

        const defaultNote =
          paymentAmountToRecord < amountDue
            ? `Cicilan dari Daftar Pesanan (${getPaymentMethodLabel(modalPaymentMethod)})`
            : `Pelunasan dari Daftar Pesanan (${getPaymentMethodLabel(modalPaymentMethod)})`;
        const cleanNotes = paymentNotes.trim() || defaultNote;

        const txResult = await createTransaction(
          {
            order_id: editingOrder.id,
            payment_method: modalPaymentMethod,
            amount: paymentAmountToRecord,
            notes: cleanNotes,
          },
          { idempotencyKey: paymentAttemptRef.current.key }
        );

        wasPaymentReplayed = txResult.replayed;
        paymentAttemptRef.current = null;
        isPaidAfterSave = txResult.data.order.payment_status === 'PAID';
        latestOrder = {
          ...latestOrder,
          paymentStatus: txResult.data.order.payment_status,
          paymentMethod: modalPaymentMethod,
          amountPaid: txResult.data.order.amount_paid,
          amountDue: txResult.data.order.amount_due,
        };
      }

      // 2. Perbarui status pesanan lewat PATCH /api/v1/orders/:id/status
      if (shouldChangeStatus) {
        const result = await updateOrderStatusApi(editingOrder.id, {
          order_status: modalStatus,
          reason: statusReason.trim() || null,
          ...(isOwner && modalStatus === 'COMPLETED' && !isPaidAfterSave && allowUnpaidCompletion
            ? { allow_unpaid_completion: true }
            : {}),
        });
        latestOrder = mapBackendOrderToRecord(result.data);
      } else if (shouldRecordPayment) {
        const refreshed = await fetchOrderDetail(editingOrder.id);
        latestOrder = mapBackendOrderToRecord(refreshed);
      }

      syncOrderRecord(latestOrder);
      await Promise.all([loadOrders(), refreshOrders()]);

      if (sendStatusWa) {
        const nextStatus = getBackendStatus(latestOrder);
        void handleSendOrderWhatsApp(
          latestOrder,
          resolveOrderDraftContext(nextStatus) ?? undefined,
          null
        );
      }

      const paymentSummaryText = isPaidAfterSave
        ? `Lunas (${getPaymentMethodLabel(modalPaymentMethod)})`
        : `Cicilan ${formatRupiah(paymentAmountToRecord)} tercatat, sisa ${formatRupiah(latestOrder.amountDue ?? 0)}`;

      pushToast(
        'success',
        `Pesanan #${latestOrder.orderCode} diperbarui`,
        shouldRecordPayment && shouldChangeStatus
          ? `${paymentSummaryText} & status: ${getStatusBadgeForOrder(latestOrder).label}.`
          : shouldRecordPayment
          ? wasPaymentReplayed
            ? `${paymentSummaryText} (terkonfirmasi tanpa pencatatan ganda).`
            : `${paymentSummaryText}.`
          : `Status cucian sekarang: ${getStatusBadgeForOrder(latestOrder).label}.`
      );
      setEditingOrder(null);
    } catch (err: unknown) {
      const apiErr = err as ApiErrorShape;
      const code = apiErr?.statusCode ?? 503;

      if (code === 401) {
        paymentAttemptRef.current = null;
        setEditingOrder(null);
        return;
      }

      if (code === 400 || code === 422) {
        paymentAttemptRef.current = null;
        const fieldMap: Record<string, string> = {};
        if (Array.isArray(apiErr.errors)) {
          for (const item of apiErr.errors) {
            if (item.field && item.message) fieldMap[item.field] = item.message;
          }
        }
        setModalFieldErrors(fieldMap);
        setModalError(apiErr.message || 'Input pembayaran atau status tidak valid. Periksa kolom yang ditandai.');
        if (code === 422) {
          try {
            const freshDetail = await fetchOrderDetail(editingOrder.id);
            const mappedFresh = mapBackendOrderToRecord(freshDetail);
            setEditingOrder(mappedFresh);
            syncOrderRecord(mappedFresh);
            void loadOrderTransactions(editingOrder.id);
          } catch {
            // Abaikan jika refresh detail gagal
          }
        }
      } else if (code === 403) {
        paymentAttemptRef.current = null;
        setModalError(apiErr.message || 'Akses ditolak untuk tindakan ini.');
        pushToast('error', 'Akses ditolak', apiErr.message || 'Tindakan ini khusus pemilik usaha.');
      } else if (code === 404) {
        paymentAttemptRef.current = null;
        pushToast('error', 'Pesanan tidak ditemukan', 'Memuat ulang daftar pesanan terbaru.');
        setEditingOrder(null);
        await loadOrders();
      } else if (code === 409) {
        paymentAttemptRef.current = null;
        setModalError(apiErr.message || 'Terjadi konflik status atau pembayaran pada pesanan ini.');
        // Muat ulang detail terbaru agar kasir melihat status/pembayaran aktual dari DB
        try {
          const freshDetail = await fetchOrderDetail(editingOrder.id);
          const mappedFresh = mapBackendOrderToRecord(freshDetail);
          setEditingOrder(mappedFresh);
          syncOrderRecord(mappedFresh);
          void loadOrderTransactions(editingOrder.id);
        } catch {
          // Abaikan jika refresh detail gagal
        }
        await loadOrders();
      } else {
        setModalError(apiErr?.message || 'Layanan sementara tidak tersedia. Silakan coba lagi.');
        setModalCanRetry(true);
      }
    } finally {
      setIsSavingModal(false);
    }
  };

  const editingCurrentStatus = editingOrder ? getBackendStatus(editingOrder) : 'RECEIVED';
  const editingAllowedNext = editingOrder ? ORDER_STATUS_TRANSITIONS[editingCurrentStatus] : [];
  const editingIsFinal = editingAllowedNext.length === 0;
  const editingAmountPaid = editingOrder?.amountPaid ?? 0;
  const editingAmountDue =
    editingOrder?.amountDue ?? Math.max(0, (editingOrder?.totalPrice ?? 0) - editingAmountPaid);
  const canCancelEditing = editingAmountPaid <= 0;
  const plannedPaymentAmount =
    markPaidInModal && editingOrder?.paymentStatus === 'UNPAID' && modalStatus !== 'CANCELLED'
      ? paymentMode === 'PARTIAL'
        ? partialAmount
        : editingAmountDue
      : 0;
  const willBeFullyPaid =
    editingOrder?.paymentStatus === 'PAID' ||
    (markPaidInModal && plannedPaymentAmount > 0 && plannedPaymentAmount >= editingAmountDue);
  const partialQuickPresets = useMemo(() => {
    if (editingAmountDue <= 1000) return [];
    const candidates = new Set<number>();
    const halfRounded = Math.floor(editingAmountDue / 2 / 1000) * 1000;
    if (halfRounded >= 1000 && halfRounded < editingAmountDue) {
      candidates.add(halfRounded);
    }
    for (const fixed of [10000, 20000, 50000]) {
      if (fixed < editingAmountDue) {
        candidates.add(fixed);
      }
    }
    return Array.from(candidates).sort((a, b) => a - b).slice(0, 3);
  }, [editingAmountDue]);

  const resetFilters = (): void => {
    setSearchInput('');
    setPaymentFilter('ALL');
    setSourceFilter('ALL');
    setStatusTab('ALL');
    setDatePreset('ALL');
    setPage(1);
  };

  const rowMenuItems = (order: OrderRecord) => {
    const status = getBackendStatus(order);
    return [
      {
        label: 'Kirim status ke WhatsApp',
        icon: <Send aria-hidden="true" />,
        onSelect: () => {
          void handleSendOrderWhatsApp(order);
        },
      },
      ...(order.paymentStatus === 'UNPAID' && status !== 'CANCELLED' && isValidUuid(order.id)
        ? [
            {
              label: 'Ingatkan pembayaran via WA',
              icon: <Send aria-hidden="true" />,
              onSelect: () => {
                void handleSendOrderWhatsApp(order, 'PAYMENT_REMINDER');
              },
            },
          ]
        : []),
      { label: 'Lihat nota digital', icon: <ExternalLink aria-hidden="true" />, href: `/nota/${order.id}` },
    ];
  };

  const sourceLabel = (order: OrderRecord): string => (order.orderSource === 'WHATSAPP' ? 'Antar-jemput' : 'Walk-in');

  const statusOf = (order: OrderRecord) => backendStatusMeta(getBackendStatus(order), order.orderSource);

  const actionLabel = (order: OrderRecord): string => {
    const isFinal = ORDER_STATUS_TRANSITIONS[getBackendStatus(order)].length === 0;
    if (!isFinal) return 'Ubah status';
    return order.paymentStatus === 'UNPAID' ? 'Catat bayar' : 'Detail';
  };

  const listSkeleton = (
    <SkeletonRegion label="Memuat daftar pesanan" className="divide-y divide-ink/[0.06]">
      {[0, 1, 2, 3, 4].map((row) => (
        <div key={row} className="flex items-center gap-6 px-5 py-5 sm:px-6">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="hidden h-4 w-24 md:block" />
          <Skeleton className="h-9 w-28 rounded-full" />
        </div>
      ))}
    </SkeletonRegion>
  );

  const emptyState = (
    <div className="px-6 py-14 text-center">
      <p className="text-section font-bold text-ink">Tidak ada pesanan yang cocok</p>
      <p className="mx-auto mt-1 max-w-[44ch] text-ui text-ink-3">Coba kata kunci lain, atau tampilkan semua status dan tanggal.</p>
      <Button variant="secondary" onClick={resetFilters} className="mt-5">
        <RotateCcw aria-hidden="true" />
        Reset filter
      </Button>
    </div>
  );

  const statusChoices = editingOrder ? ALL_ORDER_STATUSES : [];

  return (
    <AppShell
      pageTitle="Daftar Pesanan"
      pageSubtitle={`${totalItems} pesanan sesuai filter`}
      headerRight={
        <>
          <Button variant="secondary" disabled={isLoading} onClick={() => void loadOrders()}>
            <RefreshCw aria-hidden="true" className={cn(isLoading && 'motion-safe:animate-spin')} />
            Segarkan
          </Button>
          <Link
            to="/kasir"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-brand-600 px-5 text-[15px] font-semibold text-white transition-[transform,background-color] duration-150 ease-out hover:bg-brand-700 active:scale-[0.98] [&_svg]:size-[18px]"
          >
            <Plus aria-hidden="true" />
            Transaksi baru
          </Link>
        </>
      }
      mobileHeaderRight={
        <Link
          to="/kasir"
          aria-label="Transaksi baru"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white [&_svg]:size-5"
        >
          <Plus />
        </Link>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-full lg:w-[280px]">
            <label htmlFor="orders-search" className="sr-only">
              Cari pesanan
            </label>
            <Input
              id="orders-search"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Kode lacak, no. nota, nama, atau nomor HP"
              leadingIcon={<Search />}
            />
          </div>
          <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
            <Segmented
              value={paymentFilter}
              onChange={(value) => {
                setPaymentFilter(value);
                setPage(1);
              }}
              options={PAYMENT_OPTIONS}
              ariaLabel="Filter pembayaran"
              layoutId="orders-payment-indicator"
              size="sm"
            />
            <div className="grid grid-cols-2 gap-2.5 sm:flex">
            <select
              value={sourceFilter}
              onChange={(event) => {
                setSourceFilter(event.target.value as SourceFilter);
                setPage(1);
              }}
              aria-label="Filter sumber pesanan"
              className={SELECT_CLASS}
            >
              <option value="ALL">Semua sumber</option>
              <option value="WALK_IN">Walk-in</option>
              <option value="WHATSAPP">Antar-jemput (WA)</option>
            </select>
            <select
              value={datePreset}
              onChange={(event) => {
                setDatePreset(event.target.value as DatePreset);
                setPage(1);
              }}
              aria-label="Rentang tanggal"
              className={SELECT_CLASS}
            >
              <option value="ALL">Semua tanggal</option>
              <option value="TODAY">Hari ini</option>
              <option value="7D">7 hari terakhir</option>
              <option value="30D">30 hari terakhir</option>
              <option value="CUSTOM">Pilih tanggal…</option>
            </select>
            <select
              value={sortKey}
              onChange={(event) => {
                setSortKey(event.target.value as SortKey);
                setPage(1);
              }}
              aria-label="Urutkan pesanan"
              className={cn(SELECT_CLASS, 'col-span-2')}
            >
              <option value="created_desc">Terbaru masuk</option>
              <option value="created_asc">Terlama masuk</option>
              <option value="estimate_asc">Estimasi terdekat</option>
              <option value="total_desc">Tagihan terbesar</option>
            </select>
            </div>
          </div>
        </div>

        {datePreset === 'CUSTOM' && (
          <div className="flex flex-wrap items-end gap-4">
            {[
              { id: 'orders-from', label: 'Dari tanggal', value: customFrom, set: setCustomFrom, min: '', max: customTo },
              { id: 'orders-to', label: 'Sampai tanggal', value: customTo, set: setCustomTo, min: customFrom, max: '' },
            ].map((field) => (
              <div key={field.id} className="flex flex-col gap-1.5">
                <label htmlFor={field.id} className="text-[13px] font-semibold text-ink-2">
                  {field.label}
                </label>
                <input
                  id={field.id}
                  type="date"
                  value={field.value}
                  min={field.min || undefined}
                  max={field.max || undefined}
                  onChange={(event) => {
                    field.set(event.target.value);
                    setPage(1);
                  }}
                  className="h-11 rounded-inset border border-field bg-white px-3 text-base text-ink sm:text-ui"
                />
              </div>
            ))}
            {customFrom > customTo && (
              <p role="alert" className="pb-3 text-ui font-semibold text-danger">
                Tanggal mulai tidak boleh melewati tanggal selesai.
              </p>
            )}
          </div>
        )}

        {listError && (
          <div role="alert" className="flex flex-col gap-3 overflow-hidden rounded-inset bg-danger-soft px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-1 items-start gap-2.5 text-danger">
              <AlertCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-ui font-bold">Daftar pesanan gagal dimuat</p>
                <p className="mt-0.5 break-words [overflow-wrap:anywhere] text-ui">{listError.message}</p>
              </div>
            </div>
            <Button variant="danger" size="sm" className="shrink-0 self-start sm:self-center" onClick={() => void loadOrders()}>
              <RefreshCw aria-hidden="true" />
              Coba lagi
            </Button>
          </div>
        )}

        <div className="rounded-surface border border-transparent bg-white shadow-ring">
          <nav aria-label="Status pesanan" className="overflow-x-auto overscroll-x-contain px-5 [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden">
            <ul className="flex gap-6 border-b border-ink/[0.08]">
              {STATUS_TABS.map((tab) => {
                const active = statusTab === tab.key;
                return (
                  <li key={tab.key}>
                    <button
                      type="button"
                      aria-current={active ? 'true' : undefined}
                      onClick={() => {
                        setStatusTab(tab.key);
                        setPage(1);
                      }}
                      className={cn(
                        'relative inline-flex h-12 items-center gap-2 whitespace-nowrap text-ui transition-colors duration-150 ease-out',
                        active ? 'font-bold text-ink' : 'font-semibold text-ink-3 hover:text-ink-2'
                      )}
                    >
                      {tab.label}
                      {active && <span className="tabular-nums text-ink-3">{totalItems}</span>}
                      {active && (
                        <motion.span
                          layoutId="orders-status-tab-indicator"
                          aria-hidden="true"
                          className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-brand-600"
                          transition={{ type: 'spring', duration: 0.4, bounce: 0 }}
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {isLoading ? (
            listSkeleton
          ) : items.length === 0 ? (
            emptyState
          ) : (
            <>
              <table className="hidden w-full border-collapse text-left md:table">
                <thead>
                  <tr className="text-caption font-semibold text-ink-3">
                    <th scope="col" className="px-6 pb-3 pt-4 font-semibold">
                      Nota · estimasi
                    </th>
                    <th scope="col" className="px-3 pb-3 pt-4 font-semibold">
                      Pelanggan
                    </th>
                    <th scope="col" className="hidden px-3 pb-3 pt-4 font-semibold lg:table-cell">
                      Layanan
                    </th>
                    <th scope="col" className="px-3 pb-3 pt-4 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-3 pb-3 pt-4 text-right font-semibold">
                      Total
                    </th>
                    <th scope="col" className="px-6 pb-3 pt-4">
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="text-ui">
                  {items.map((order) => {
                    const meta = statusOf(order);
                    const cancelled = getBackendStatus(order) === 'CANCELLED';
                    return (
                      <tr key={order.id} className="border-t border-ink/[0.06] align-top">
                        <td className="px-6 py-4">
                          <p className={cn('font-bold tabular-nums', cancelled ? 'text-ink-3 line-through' : 'text-ink')}>
                            #{order.orderCode}
                          </p>
                          {order.trackingCode && (
                            <p className="mt-0.5 font-mono text-caption font-semibold text-brand-700">
                              Kode Lacak: {order.trackingCode}
                            </p>
                          )}
                          <p className="mt-0.5 text-caption tabular-nums text-ink-3">{order.estimateShortLabel}</p>
                        </td>
                        <td className="px-3 py-4">
                          <p className="font-semibold text-ink">{order.customerName}</p>
                          <p className="mt-0.5 text-caption tabular-nums text-ink-3">
                            {order.customerPhone} · {sourceLabel(order)}
                          </p>
                        </td>
                        <td className="hidden max-w-[240px] px-3 py-4 text-ink-2 lg:table-cell">
                          {order.serviceSummary}
                          {order.statusReason && <p className="mt-1 text-caption text-ink-3">Alasan: {order.statusReason}</p>}
                        </td>
                        <td className="px-3 py-4">
                          <StatusDot tone={meta.tone}>{meta.label}</StatusDot>
                          <PaymentLabel status={order.paymentStatus} className="mt-1 block pl-4 text-caption" />
                        </td>
                        <td className="whitespace-nowrap px-3 py-4 text-right tabular-nums">
                          <p className="font-bold text-ink">{formatRupiah(order.totalPrice)}</p>
                          {order.paymentStatus === 'UNPAID' && (order.amountPaid ?? 0) > 0 && (
                            <p className="mt-0.5 text-caption font-semibold text-warning">Sisa {formatRupiah(order.amountDue ?? 0)}</p>
                          )}
                        </td>
                        <td className="px-6 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="secondary" size="sm" onClick={() => openStatusModal(order)}>
                              {actionLabel(order)}
                            </Button>
                            <RowMenu label={`Aksi lain untuk #${order.orderCode}`} items={rowMenuItems(order)} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <ul className="divide-y divide-ink/[0.06] md:hidden">
                {items.map((order) => {
                  const meta = statusOf(order);
                  return (
                    <li key={order.id} className="px-5 py-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-caption font-semibold tabular-nums text-ink-3">
                            #{order.orderCode}
                            {order.trackingCode && (
                              <span className="ml-2 font-mono font-bold text-brand-700">
                                · {order.trackingCode}
                              </span>
                            )}
                          </p>
                          <p className="mt-0.5 font-bold text-ink">{order.customerName}</p>
                          <p className="mt-0.5 text-ui text-ink-2">{order.serviceSummary}</p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <p className="text-section font-bold text-ink">{formatRupiah(order.totalPrice)}</p>
                          {order.paymentStatus === 'UNPAID' && (order.amountPaid ?? 0) > 0 && (
                            <p className="mt-0.5 text-caption font-semibold text-warning">
                              Sisa {formatRupiah(order.amountDue ?? 0)}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <StatusDot tone={meta.tone}>{meta.label}</StatusDot>
                          <PaymentLabel status={order.paymentStatus} className="text-caption" />
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button variant="secondary" size="sm" onClick={() => openStatusModal(order)}>
                            {actionLabel(order)}
                          </Button>
                          <RowMenu label={`Aksi lain untuk #${order.orderCode}`} items={rowMenuItems(order)} />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/[0.08] px-5 py-3.5 text-ui text-ink-3 sm:px-6">
            <span className="tabular-nums">
              {items.length} dari {totalItems} pesanan
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Halaman sebelumnya"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="flex size-10 items-center justify-center rounded-full text-ink-2 transition-colors duration-150 ease-out hover:bg-canvas disabled:opacity-35 [&_svg]:size-[18px]"
              >
                <ChevronLeft />
              </button>
              <span className="px-2 font-semibold tabular-nums text-ink-2">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                aria-label="Halaman berikutnya"
                disabled={page >= totalPages || isLoading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="flex size-10 items-center justify-center rounded-full text-ink-2 transition-colors duration-150 ease-out hover:bg-canvas disabled:opacity-35 [&_svg]:size-[18px]"
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        </div>
      </div>

      <Drawer
        open={Boolean(editingOrder)}
        onClose={() => {
          if (!isSavingModal) setEditingOrder(null);
        }}
        title={editingOrder ? `Ubah status · #${editingOrder.orderCode}` : ''}
        description={
          editingOrder
            ? `${editingOrder.customerName}${
                editingOrder.trackingCode ? ` · Kode Lacak ${editingOrder.trackingCode}` : ''
              } · sekarang ${getStatusLabelForOrder(editingOrder, editingCurrentStatus).toLowerCase()}`
            : undefined
        }
        footer={
          editingOrder ? (
            <>
              <Button variant="ghost" disabled={isSavingModal} onClick={() => setEditingOrder(null)}>
                Tutup
              </Button>
              <Button
                variant={modalStatus === 'CANCELLED' ? 'danger' : 'primary'}
                disabled={isSavingModal || (editingIsFinal && !(editingOrder.paymentStatus === 'UNPAID' && markPaidInModal))}
                onClick={() => void handleSaveStatusModal()}
              >
                {isSavingModal ? 'Menyimpan…' : 'Simpan perubahan'}
              </Button>
            </>
          ) : undefined
        }
      >
        {editingOrder && (
          <div className="flex flex-col gap-6">
            {modalError && (
              <div role="alert" className="flex flex-col gap-2 overflow-hidden rounded-inset bg-danger-soft px-4 py-3 text-ui text-danger sm:flex-row sm:items-start sm:justify-between">
                <span className="flex min-w-0 flex-1 items-start gap-2">
                  <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">{modalError}</span>
                </span>
                {modalCanRetry && (
                  <button type="button" onClick={() => void handleSaveStatusModal()} className="shrink-0 self-start font-bold underline sm:self-center">
                    Coba lagi
                  </button>
                )}
              </div>
            )}

            <fieldset>
              <legend className="mb-2 text-[13px] font-semibold text-ink-2">Status tujuan</legend>
              {editingIsFinal ? (
                <p className="rounded-inset bg-canvas px-4 py-3 text-ui text-ink-2">
                  Status sudah final ({getStatusLabelForOrder(editingOrder, editingCurrentStatus)}), jadi tidak bisa diubah lagi.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {statusChoices.map((choice) => {
                    const stay = choice === editingCurrentStatus;
                    const isAllowed = stay || editingAllowedNext.includes(choice);
                    const undo = !stay && isAllowed && isUndoTransition(editingCurrentStatus, choice);
                    const isCancel = choice === 'CANCELLED';
                    const disabledCancel = isCancel && !canCancelEditing;
                    const isDisabled = isSavingModal || !isAllowed || disabledCancel;
                    const selected = modalStatus === choice;
                    const disabledTitle = disabledCancel
                      ? 'Pesanan yang sudah dibayar tidak dapat dibatalkan.'
                      : !isAllowed
                      ? choice === 'COMPLETED'
                        ? 'Ubah ke Sedang Dicuci atau Siap Diambil/Diantar terlebih dahulu sebelum menandai Selesai.'
                        : choice === 'RECEIVED'
                        ? 'Ubah ke Sedang Dicuci terlebih dahulu sebelum kembali ke Diterima.'
                        : 'Transisi status ini tidak tersedia dari status saat ini.'
                      : undefined;
                    const choiceLabel = getStatusLabelForOrder(editingOrder, choice);
                    const label = stay
                      ? `Tetap ${choiceLabel.toLowerCase()}`
                      : undo
                        ? `Kembalikan ke ${choiceLabel.toLowerCase()}`
                        : isCancel
                          ? 'Batalkan pesanan'
                          : choiceLabel;
                    return (
                      <label
                        key={choice}
                        title={disabledTitle}
                        className={cn(
                          'flex min-h-12 cursor-pointer items-center gap-3 rounded-inset border px-4 text-ui font-semibold transition-[border-color,box-shadow] duration-150 ease-out',
                          'has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600',
                          isDisabled && 'cursor-not-allowed opacity-45',
                          selected
                            ? isCancel
                              ? 'border-danger text-danger shadow-[0_0_0_1px_theme(colors.danger.DEFAULT)]'
                              : 'border-brand-600 text-ink shadow-[0_0_0_1px_theme(colors.brand.600)]'
                            : isCancel
                              ? 'border-field text-danger'
                              : 'border-field text-ink-2 hover:border-ink-3'
                        )}
                      >
                        <input
                          type="radio"
                          name="order-status-choice"
                          value={choice}
                          checked={selected}
                          disabled={isDisabled}
                          onChange={() => {
                            setModalStatus(choice);
                            setModalError(null);
                            if (choice === 'READY') setSendStatusWa(true);
                            if (isCancel) setMarkPaidInModal(false);
                          }}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={cn(
                            'size-[18px] shrink-0 rounded-full border-2 bg-white transition-[border-width,border-color] duration-150 ease-out',
                            selected ? (isCancel ? 'border-[5px] border-danger' : 'border-[5px] border-brand-600') : 'border-field'
                          )}
                        />
                        <span className="flex-1">{label}</span>
                        {undo && <RotateCcw aria-hidden="true" className="size-4 text-ink-3" />}
                        {isCancel && <XCircle aria-hidden="true" className="size-4" />}
                      </label>
                    );
                  })}
                </div>
              )}
              {modalFieldErrors.order_status && (
                <p className="mt-2 text-caption font-semibold text-danger">{modalFieldErrors.order_status}</p>
              )}
              {!editingIsFinal && !canCancelEditing && (
                <p className="mt-2 text-caption text-ink-3">
                  Batalkan tidak tersedia karena pesanan sudah dibayar {formatRupiah(editingAmountPaid)}.
                </p>
              )}
            </fieldset>

            {!editingIsFinal && modalStatus !== editingCurrentStatus && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="status-reason-input" className="text-[13px] font-semibold text-ink-2">
                  Alasan {modalStatus === 'CANCELLED' ? '(disarankan)' : '(opsional)'}
                </label>
                <Input
                  id="status-reason-input"
                  maxLength={255}
                  disabled={isSavingModal}
                  value={statusReason}
                  onChange={(event) => setStatusReason(event.target.value)}
                  placeholder={modalStatus === 'CANCELLED' ? 'Contoh: pelanggan membatalkan' : 'Contoh: salah pilih status'}
                  error={modalFieldErrors.reason}
                />
              </div>
            )}

            {editingOrder.paymentStatus === 'UNPAID' && editingCurrentStatus !== 'CANCELLED' && modalStatus !== 'CANCELLED' && (
              <div className="flex flex-col gap-3 rounded-inset bg-canvas p-4">
                <Checkbox
                  checked={markPaidInModal}
                  disabled={isSavingModal}
                  tone="success"
                  onChange={(checked) => {
                    setMarkPaidInModal(checked);
                    setModalFieldErrors((prev) => {
                      if (!prev.amount) return prev;
                      const next = { ...prev };
                      delete next.amount;
                      return next;
                    });
                    if (checked) {
                      setAllowUnpaidCompletion(false);
                    }
                  }}
                >
                  <span className="font-semibold text-ink">Catat pembayaran sekarang</span>{' '}
                  <span className="tabular-nums">(Sisa {formatRupiah(editingAmountDue)})</span>
                </Checkbox>

                {markPaidInModal && (
                  <div className="flex flex-col gap-3 pt-1">
                    <Segmented
                      value={paymentMode}
                      onChange={(value) => {
                        setPaymentMode(value as PaymentMode);
                        setModalError(null);
                        setModalFieldErrors((prev) => {
                          if (!prev.amount) return prev;
                          const next = { ...prev };
                          delete next.amount;
                          return next;
                        });
                      }}
                      options={PAYMENT_MODE_OPTIONS}
                      ariaLabel="Jenis pembayaran"
                      layoutId="orders-paymode-indicator"
                      size="sm"
                      className="w-full bg-white"
                    />

                    {paymentMode === 'PARTIAL' && (
                      <div className="flex flex-col gap-2">
                        <label htmlFor="partial-payment-amount" className="text-[13px] font-semibold text-ink-2">
                          Nominal cicilan
                        </label>
                        <Input
                          id="partial-payment-amount"
                          type="text"
                          inputMode="numeric"
                          disabled={isSavingModal}
                          value={partialAmountText}
                          onChange={(event) => {
                            const numeric = parseRupiahInput(event.target.value);
                            setPartialAmount(numeric);
                            setPartialAmountText(numeric > 0 ? formatRupiah(numeric) : '');
                            setModalFieldErrors((prev) => {
                              if (!prev.amount) return prev;
                              const next = { ...prev };
                              delete next.amount;
                              return next;
                            });
                          }}
                          placeholder={`Maksimal ${formatRupiah(editingAmountDue)}`}
                          className="bg-white tabular-nums"
                          error={modalFieldErrors.amount}
                        />
                        {partialQuickPresets.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {partialQuickPresets.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                disabled={isSavingModal}
                                onClick={() => {
                                  setPartialAmount(preset);
                                  setPartialAmountText(formatRupiah(preset));
                                  setModalFieldErrors((prev) => {
                                    if (!prev.amount) return prev;
                                    const next = { ...prev };
                                    delete next.amount;
                                    return next;
                                  });
                                }}
                                className={cn(
                                  'h-8 rounded-full border px-3 text-caption font-semibold tabular-nums transition-colors duration-150 ease-out',
                                  partialAmount === preset
                                    ? 'border-brand-600 bg-brand-50 text-brand-700'
                                    : 'border-field bg-white text-ink-2 hover:border-ink-3'
                                )}
                              >
                                {formatRupiah(preset)}
                              </button>
                            ))}
                          </div>
                        )}
                        {partialAmount > 0 && partialAmount <= editingAmountDue && (
                          <p className="text-caption tabular-nums text-ink-3">
                            Sisa tagihan setelah bayar:{' '}
                            <span className="font-bold text-ink">
                              {formatRupiah(editingAmountDue - partialAmount)}
                            </span>
                          </p>
                        )}
                      </div>
                    )}

                    <Segmented
                      value={modalPaymentMethod}
                      onChange={(value) => setModalPaymentMethod(value as PaymentMethod)}
                      options={METHOD_OPTIONS}
                      ariaLabel="Metode pembayaran"
                      layoutId="orders-method-indicator"
                      size="sm"
                      className="w-full bg-white"
                    />

                    <div className="flex flex-col gap-1">
                      <label htmlFor="payment-notes-input" className="text-[13px] font-semibold text-ink-2">
                        Catatan pembayaran (opsional)
                      </label>
                      <Input
                        id="payment-notes-input"
                        maxLength={255}
                        disabled={isSavingModal}
                        value={paymentNotes}
                        onChange={(event) => setPaymentNotes(event.target.value)}
                        placeholder={
                          paymentMode === 'PARTIAL' ? 'Contoh: DP awal tunai' : 'Contoh: pelunasan saat diambil'
                        }
                        className="bg-white"
                      />
                    </div>
                  </div>
                )}

                {isOwner && modalStatus === 'COMPLETED' && !willBeFullyPaid && (
                  <Checkbox checked={allowUnpaidCompletion} disabled={isSavingModal} tone="warning" onChange={setAllowUnpaidCompletion}>
                    <span className="inline-flex items-center gap-1 font-semibold text-warning">
                      <ShieldAlert aria-hidden="true" className="size-4" />
                      Khusus pemilik:
                    </span>{' '}
                    selesaikan walau belum lunas (piutang tetap tercatat).
                  </Checkbox>
                )}
                {!isOwner && modalStatus === 'COMPLETED' && !willBeFullyPaid && (
                  <p className="text-caption font-semibold text-warning">
                    {markPaidInModal && paymentMode === 'PARTIAL'
                      ? 'Pesanan belum lunas dengan cicilan ini. Pilih Bayar lunas sebelum menandai selesai.'
                      : 'Pesanan belum lunas. Catat pelunasan dulu sebelum menandai selesai.'}
                  </p>
                )}
              </div>
            )}

            <section aria-label="Riwayat pembayaran pesanan" className="flex flex-col gap-2.5 rounded-inset border border-ink/[0.08] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[13px] font-bold text-ink">Riwayat pembayaran</h3>
                <div className="flex items-center gap-2 text-caption tabular-nums text-ink-3">
                  <span>Terbayar {formatRupiah(editingAmountPaid)}</span>
                  <span>·</span>
                  <span>Sisa {formatRupiah(editingAmountDue)}</span>
                </div>
              </div>

              {isLoadingOrderTx ? (
                <div className="flex flex-col gap-2 py-1">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-3/4" />
                </div>
              ) : orderTxError ? (
                <div className="flex items-center justify-between gap-2 overflow-hidden rounded-inset bg-danger-soft px-3 py-2 text-caption text-danger">
                  <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">{orderTxError}</span>
                  <button
                    type="button"
                    onClick={() => void loadOrderTransactions(editingOrder.id)}
                    className="shrink-0 font-bold underline"
                  >
                    Coba lagi
                  </button>
                </div>
              ) : orderTransactions.length === 0 ? (
                <p className="text-caption text-ink-3">Belum ada pembayaran tercatat untuk pesanan ini.</p>
              ) : (
                <>
                  <ul className="divide-y divide-ink/[0.06]">
                    {orderTransactions.map((tx) => {
                      const paidTime = formatPaidAtWib(tx.paid_at);
                      const recorderLabel = tx.recorder ? tx.recorder.name : 'Sistem';
                      return (
                        <li key={tx.id} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                          <div className="min-w-0">
                            <p className="text-caption font-semibold text-ink">
                              {getPaymentMethodLabel(tx.payment_method)} · {recorderLabel}
                            </p>
                            <p className="text-caption tabular-nums text-ink-3">{paidTime.fullLabel}</p>
                            {tx.notes && <p className="mt-0.5 break-words text-caption text-ink-2">{tx.notes}</p>}
                          </div>
                          <span className="shrink-0 text-ui font-bold tabular-nums text-ink">
                            {formatRupiah(tx.amount)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  <Link
                    to={`/riwayat-pembayaran?order_id=${encodeURIComponent(editingOrder.id)}&q=${encodeURIComponent(editingOrder.orderCode)}`}
                    onClick={() => setEditingOrder(null)}
                    className="mt-1 inline-flex items-center gap-1 self-start text-caption font-bold text-brand-700 underline-offset-4 hover:underline [&_svg]:size-3.5"
                  >
                    Buka di Riwayat Pembayaran
                    <ExternalLink aria-hidden="true" />
                  </Link>
                </>
              )}
            </section>

            <Checkbox checked={sendStatusWa} disabled={isSavingModal} onChange={setSendStatusWa}>
              Buka WhatsApp pelanggan setelah tersimpan
            </Checkbox>
          </div>
        )}
      </Drawer>
    </AppShell>
  );
}

export default OrdersPage;
