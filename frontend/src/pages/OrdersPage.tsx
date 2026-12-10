import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpDown,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Store,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { Badge, BadgeVariant } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { cn } from '../lib/utils';
import { mapBackendOrderToRecord, useApp } from '../context/AppContext';
import { ApiErrorShape } from '../lib/axios';
import {
  BackendOrderStatus,
  FetchOrdersParams,
  OrderRecord,
  PaymentMethod,
} from '../types/pos';
import {
  createTransaction,
  fetchOrderDetail,
  fetchOrdersWithMeta,
  updateOrderStatusApi,
} from '../services/posApi';
import { formatRupiah, getPaymentMethodLabel, toWhatsAppLink } from '../utils/format';

type StatusTab = 'ALL' | BackendOrderStatus;
type PaymentFilter = 'ALL' | 'PAID' | 'UNPAID';
type SourceFilter = 'ALL' | 'WALK_IN' | 'WHATSAPP';
type DatePreset = 'ALL' | 'TODAY' | '7D' | '30D' | 'CUSTOM';
type SortKey = 'created_desc' | 'created_asc' | 'estimate_asc' | 'total_desc';

const PAGE_SIZE = 10;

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
  PROCESSING: { label: 'Diproses', variant: 'warning' },
  READY: { label: 'Siap Ambil/Antar', variant: 'info' },
  COMPLETED: { label: 'Selesai', variant: 'success' },
  CANCELLED: { label: 'Dibatalkan', variant: 'danger' },
};

function toLocalIsoDate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function isoDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return toLocalIsoDate(d);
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
  if (status === 'READY') {
    return {
      label: order.orderSource === 'WHATSAPP' ? 'Siap Antar' : 'Siap Ambil',
      variant: 'info',
    };
  }
  return BACKEND_STATUS_META[status];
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

  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>(() =>
    searchParams.get('payment') === 'UNPAID' ? 'UNPAID' : 'ALL'
  );
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL');
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [customFrom, setCustomFrom] = useState<string>(() => isoDateOffset(-6));
  const [customTo, setCustomTo] = useState<string>(() => isoDateOffset(0));
  const [sortKey, setSortKey] = useState<SortKey>('created_desc');
  const [page, setPage] = useState<number>(1);

  const [items, setItems] = useState<OrderRecord[]>([]);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [listError, setListError] = useState<{ statusCode: number; message: string } | null>(null);

  // Modal Ubah Status & Pelunasan
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const [modalStatus, setModalStatus] = useState<BackendOrderStatus>('READY');
  const [statusReason, setStatusReason] = useState<string>('');
  const [allowUnpaidCompletion, setAllowUnpaidCompletion] = useState<boolean>(false);
  const [markPaidInModal, setMarkPaidInModal] = useState<boolean>(false);
  const [modalPaymentMethod, setModalPaymentMethod] = useState<PaymentMethod>('CASH');
  const [sendStatusWa, setSendStatusWa] = useState<boolean>(false);
  const [isSavingModal, setIsSavingModal] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalFieldErrors, setModalFieldErrors] = useState<Record<string, string>>({});
  const [modalCanRetry, setModalCanRetry] = useState<boolean>(false);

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
      const today = isoDateOffset(0);
      params.from = today;
      params.to = today;
    } else if (datePreset === '7D') {
      params.from = isoDateOffset(-6);
      params.to = isoDateOffset(0);
    } else if (datePreset === '30D') {
      params.from = isoDateOffset(-29);
      params.to = isoDateOffset(0);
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

  const openStatusModal = (order: OrderRecord): void => {
    const current = getBackendStatus(order);
    const allowed = ORDER_STATUS_TRANSITIONS[current];
    const defaultNext =
      allowed.find((s) => s !== 'CANCELLED' && !isUndoTransition(current, s)) ?? current;

    setEditingOrder(order);
    setModalStatus(defaultNext);
    setStatusReason(order.statusReason || '');
    setAllowUnpaidCompletion(false);
    setMarkPaidInModal(false);
    setModalPaymentMethod('CASH');
    setSendStatusWa(defaultNext === 'READY');
    setModalError(null);
    setModalFieldErrors({});
    setModalCanRetry(false);
  };

  const buildStatusWaText = (
    order: OrderRecord,
    targetStatus: BackendOrderStatus,
    isPaidNow: boolean
  ): string => {
    const receiptLink = `${window.location.origin}/nota/${order.id}`;
    const paymentText = isPaidNow ? 'Lunas' : `Belum Lunas (${formatRupiah(order.amountDue ?? order.totalPrice)})`;
    if (targetStatus === 'READY') {
      return `Halo Kak ${order.customerName}, cucian Anda dengan nota #${order.orderCode} sudah ${
        order.orderSource === 'WHATSAPP' ? 'siap diantar' : 'siap diambil di JB Laundry'
      }. Total tagihan: ${formatRupiah(order.totalPrice)} (${paymentText}).\nNota digital: ${receiptLink}`;
    }
    if (targetStatus === 'COMPLETED') {
      return `Halo Kak ${order.customerName}, pesanan #${order.orderCode} telah selesai (${paymentText}). Terima kasih sudah menggunakan JB Laundry!\nNota digital: ${receiptLink}`;
    }
    if (targetStatus === 'CANCELLED') {
      return `Halo Kak ${order.customerName}, pesanan #${order.orderCode} telah dibatalkan${
        statusReason.trim() ? ` (${statusReason.trim()})` : ''
      }. Hubungi kami bila ada pertanyaan.`;
    }
    return `Halo Kak ${order.customerName}, status cucian #${order.orderCode} saat ini: ${
      BACKEND_STATUS_META[targetStatus].label
    }. Total: ${formatRupiah(order.totalPrice)} (${paymentText}).\nNota digital: ${receiptLink}`;
  };

  const handleSaveStatusModal = async (): Promise<void> => {
    if (!editingOrder || isSavingModal) return;

    const currentStatus = getBackendStatus(editingOrder);
    const amountDue = editingOrder.amountDue ?? Math.max(0, editingOrder.totalPrice - (editingOrder.amountPaid ?? 0));
    const shouldRecordPayment =
      markPaidInModal && editingOrder.paymentStatus === 'UNPAID' && amountDue > 0 && modalStatus !== 'CANCELLED';
    const shouldChangeStatus = modalStatus !== currentStatus;

    if (!shouldRecordPayment && !shouldChangeStatus) {
      pushToast('info', 'Tidak ada perubahan', 'Pilih status baru atau centang pelunasan terlebih dahulu.');
      return;
    }

    setIsSavingModal(true);
    setModalError(null);
    setModalFieldErrors({});
    setModalCanRetry(false);

    let latestOrder: OrderRecord = editingOrder;
    let isPaidAfterSave = editingOrder.paymentStatus === 'PAID';

    try {
      // 1. Catat pelunasan nyata lewat POST /api/v1/transactions terlebih dahulu bila dicentang
      if (shouldRecordPayment) {
        await createTransaction({
          order_id: editingOrder.id,
          payment_method: modalPaymentMethod,
          amount: amountDue,
          notes: `Pelunasan dari Daftar Pesanan (${getPaymentMethodLabel(modalPaymentMethod)})`,
        });
        isPaidAfterSave = true;
        latestOrder = {
          ...latestOrder,
          paymentStatus: 'PAID',
          paymentMethod: modalPaymentMethod,
          amountPaid: latestOrder.totalPrice,
          amountDue: 0,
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
        const waMsg = buildStatusWaText(latestOrder, getBackendStatus(latestOrder), isPaidAfterSave);
        window.open(toWhatsAppLink(latestOrder.customerPhone, waMsg), '_blank', 'noopener,noreferrer');
      }

      pushToast(
        'success',
        `Pesanan #${latestOrder.orderCode} diperbarui`,
        shouldRecordPayment && shouldChangeStatus
          ? `Lunas (${getPaymentMethodLabel(modalPaymentMethod)}) & status: ${getStatusBadgeForOrder(latestOrder).label}.`
          : shouldRecordPayment
          ? `Pembayaran ${getPaymentMethodLabel(modalPaymentMethod)} sebesar ${formatRupiah(amountDue)} tercatat.`
          : `Status cucian sekarang: ${getStatusBadgeForOrder(latestOrder).label}.`
      );
      setEditingOrder(null);
    } catch (err: unknown) {
      const apiErr = err as ApiErrorShape;
      const code = apiErr?.statusCode ?? 503;

      if (code === 401) {
        setEditingOrder(null);
        return;
      }

      if (code === 400) {
        const fieldMap: Record<string, string> = {};
        if (Array.isArray(apiErr.errors)) {
          for (const item of apiErr.errors) {
            if (item.field && item.message) fieldMap[item.field] = item.message;
          }
        }
        setModalFieldErrors(fieldMap);
        setModalError(apiErr.message || 'Input perubahan status tidak valid. Periksa kolom yang ditandai.');
      } else if (code === 403) {
        setModalError(apiErr.message || 'Akses ditolak untuk tindakan ini.');
        pushToast('error', 'Akses ditolak', apiErr.message || 'Tindakan ini khusus pemilik usaha.');
      } else if (code === 404) {
        pushToast('error', 'Pesanan tidak ditemukan', 'Memuat ulang daftar pesanan terbaru.');
        setEditingOrder(null);
        await loadOrders();
      } else if (code === 409) {
        setModalError(apiErr.message || 'Terjadi konflik status atau pembayaran pada pesanan ini.');
        // Muat ulang detail terbaru agar kasir melihat status/pembayaran aktual dari DB
        try {
          const freshDetail = await fetchOrderDetail(editingOrder.id);
          const mappedFresh = mapBackendOrderToRecord(freshDetail);
          setEditingOrder(mappedFresh);
          syncOrderRecord(mappedFresh);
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

  const buildQuickWaUrl = (order: OrderRecord): string => {
    const status = getBackendStatus(order);
    return toWhatsAppLink(
      order.customerPhone,
      buildStatusWaText(order, status, order.paymentStatus === 'PAID')
    );
  };

  const editingCurrentStatus = editingOrder ? getBackendStatus(editingOrder) : 'RECEIVED';
  const editingAllowedNext = editingOrder ? ORDER_STATUS_TRANSITIONS[editingCurrentStatus] : [];
  const editingIsFinal = editingAllowedNext.length === 0;
  const editingAmountPaid = editingOrder?.amountPaid ?? 0;
  const editingAmountDue =
    editingOrder?.amountDue ?? Math.max(0, (editingOrder?.totalPrice ?? 0) - editingAmountPaid);
  const canCancelEditing = editingAmountPaid <= 0;

  return (
    <AppShell
      pageTitle="Daftar Pesanan"
      pageSubtitle={`${totalItems} pesanan sesuai filter aktif · sinkron real-time dengan backend`}
      headerRight={
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            disabled={isLoading}
            onClick={() => void loadOrders()}
          >
            <RefreshCw className={cn('w-4 h-4 text-slate-600', isLoading && 'animate-spin')} />
            <span>Segarkan</span>
          </Button>
          <Link
            to="/kasir"
            className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-lg bg-brand-600 text-white hover:bg-brand-800 font-semibold text-[15px] transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span>Transaksi Baru</span>
          </Link>
        </div>
      }
      mobileHeaderRight={
        <Link
          to="/kasir"
          aria-label="Transaksi Baru"
          className="w-9 h-9 rounded-lg bg-brand-600 text-white flex items-center justify-center"
        >
          <Plus className="w-4 h-4" />
        </Link>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Filter Bar Baris 1: Pencarian, Pembayaran, Sumber */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex-1 max-w-md">
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari #JBL-..., nama pelanggan, atau nomor HP (08.../62...)"
              leadingIcon={<Search className="w-4 h-4" />}
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium text-slate-500">Bayar:</span>
            {(
              [
                { key: 'ALL', label: 'Semua' },
                { key: 'PAID', label: 'Lunas' },
                { key: 'UNPAID', label: 'Belum Lunas' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setPaymentFilter(opt.key);
                  setPage(1);
                }}
                className={cn(
                  'h-9 px-3 rounded-full border text-[13px] font-semibold transition-all',
                  paymentFilter === opt.key
                    ? 'bg-brand-600 border-brand-600 text-white'
                    : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                )}
              >
                {opt.label}
              </button>
            ))}

            <select
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value as SourceFilter);
                setPage(1);
              }}
              aria-label="Filter sumber pesanan"
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-brand-600"
            >
              <option value="ALL">Semua sumber</option>
              <option value="WALK_IN">Walk-in</option>
              <option value="WHATSAPP">WhatsApp / Antar-Jemput</option>
            </select>

            <div className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <select
                value={datePreset}
                onChange={(e) => {
                  setDatePreset(e.target.value as DatePreset);
                  setPage(1);
                }}
                aria-label="Filter rentang tanggal pesanan"
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-brand-600"
              >
                <option value="ALL">Semua tanggal</option>
                <option value="TODAY">Hari ini (WIB)</option>
                <option value="7D">7 hari terakhir</option>
                <option value="30D">30 hari terakhir</option>
                <option value="CUSTOM">Tanggal kustom</option>
              </select>
            </div>

            <div className="inline-flex items-center gap-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <select
                value={sortKey}
                onChange={(e) => {
                  setSortKey(e.target.value as SortKey);
                  setPage(1);
                }}
                aria-label="Urutkan pesanan"
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-brand-600"
              >
                <option value="created_desc">Terbaru masuk</option>
                <option value="created_asc">Terlama masuk</option>
                <option value="estimate_asc">Estimasi selesai terdekat</option>
                <option value="total_desc">Total tagihan terbesar</option>
              </select>
            </div>
          </div>
        </div>

        {/* Picker Tanggal Kustom (WIB) */}
        {datePreset === 'CUSTOM' && (
          <div className="bg-white border border-brand-200 rounded-xl p-3.5 flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="orders-from" className="text-xs font-semibold text-slate-600">
                Dari tanggal (WIB)
              </label>
              <input
                id="orders-from"
                type="date"
                value={customFrom}
                max={customTo || undefined}
                onChange={(e) => {
                  setCustomFrom(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-slate-300 px-2.5 text-xs text-slate-900"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="orders-to" className="text-xs font-semibold text-slate-600">
                Sampai tanggal (WIB)
              </label>
              <input
                id="orders-to"
                type="date"
                value={customTo}
                min={customFrom || undefined}
                onChange={(e) => {
                  setCustomTo(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-slate-300 px-2.5 text-xs text-slate-900"
              />
            </div>
            {customFrom > customTo && (
              <p className="text-xs font-medium text-rose-600">
                Tanggal mulai tidak boleh melebihi tanggal selesai.
              </p>
            )}
          </div>
        )}

        {/* Error Banner (mis. 503 / jaringan offline) */}
        {listError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-rose-900">Gagal memuat daftar pesanan</p>
                <p className="text-xs text-rose-700 mt-0.5">{listError.message}</p>
              </div>
            </div>
            <Button variant="danger" size="sm" onClick={() => void loadOrders()}>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </Button>
          </div>
        )}

        {/* Kartu Tabel Pesanan */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Underline Status Tabs selaras OrderStatus Backend */}
          <div className="px-4 sm:px-5 border-b border-slate-200 flex items-center gap-5 overflow-x-auto">
            {(
              [
                { key: 'ALL', label: 'Semua' },
                { key: 'RECEIVED', label: 'Diterima' },
                { key: 'PROCESSING', label: 'Diproses' },
                { key: 'READY', label: 'Siap Ambil/Antar' },
                { key: 'COMPLETED', label: 'Selesai' },
                { key: 'CANCELLED', label: 'Dibatalkan' },
              ] as const
            ).map((tab) => {
              const active = statusTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setStatusTab(tab.key);
                    setPage(1);
                  }}
                  className={cn(
                    'py-3.5 border-b-2 inline-flex items-center gap-2 text-sm whitespace-nowrap transition-colors',
                    active
                      ? 'border-brand-600 text-brand-600 font-semibold'
                      : 'border-transparent text-slate-600 font-medium hover:text-slate-900'
                  )}
                >
                  <span>{tab.label}</span>
                  {active && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums bg-brand-100 text-brand-800">
                      {totalItems}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Tabel Desktop */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-5">No. Nota · Estimasi</th>
                  <th className="py-3 px-4">Pelanggan</th>
                  <th className="py-3 px-4">Layanan</th>
                  <th className="py-3 px-4">Status cucian · Bayar</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-5 text-right">Aksi cepat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-500">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                        <span>Memuat data pesanan dari server...</span>
                      </span>
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Tidak ada pesanan yang cocok dengan filter saat ini.
                    </td>
                  </tr>
                ) : (
                  items.map((order) => {
                    const statusBadge = getStatusBadgeForOrder(order);
                    const backendStatus = getBackendStatus(order);
                    const isFinal = ORDER_STATUS_TRANSITIONS[backendStatus].length === 0;
                    return (
                      <tr
                        key={order.id}
                        className={cn(
                          'hover:bg-slate-50/70 transition-colors',
                          backendStatus === 'CANCELLED' && 'opacity-75 bg-slate-50/40'
                        )}
                      >
                        <td className="py-3.5 px-5 align-top">
                          <p className="font-semibold text-slate-900 tabular-nums">
                            #{order.orderCode}
                          </p>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span className="text-xs text-slate-500">
                              {order.estimateShortLabel}
                            </span>
                            {order.estimateSource && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                {order.estimateSource}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top">
                          <p className="font-semibold text-slate-900">{order.customerName}</p>
                          <p className="text-xs text-slate-500 tabular-nums">{order.customerPhone}</p>
                          <p
                            className={cn(
                              'inline-flex items-center gap-1 text-xs mt-0.5',
                              order.orderSource === 'WHATSAPP'
                                ? 'text-sky-700 font-medium'
                                : 'text-slate-500'
                            )}
                          >
                            {order.orderSource === 'WHATSAPP' ? (
                              <>
                                <Truck className="w-3.5 h-3.5" />
                                <span>WhatsApp</span>
                              </>
                            ) : (
                              <>
                                <Store className="w-3.5 h-3.5" />
                                <span>Walk-in</span>
                              </>
                            )}
                          </p>
                        </td>

                        <td className="py-3.5 px-4 align-top text-slate-600 max-w-[220px]">
                          <p>{order.serviceSummary}</p>
                          {order.statusReason && (
                            <p className="text-[11px] text-slate-500 mt-1 italic">
                              Alasan: {order.statusReason}
                            </p>
                          )}
                        </td>

                        <td className="py-3.5 px-4 align-top">
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                            <Badge variant={order.paymentStatus === 'PAID' ? 'success' : 'warning'}>
                              {order.paymentStatus === 'PAID' ? 'Lunas' : 'Belum Lunas'}
                            </Badge>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top text-right tabular-nums whitespace-nowrap">
                          <p className="font-bold text-slate-900">{formatRupiah(order.totalPrice)}</p>
                          {order.paymentStatus === 'UNPAID' && (order.amountPaid ?? 0) > 0 && (
                            <p className="text-[11px] text-amber-700 mt-0.5">
                              Sisa {formatRupiah(order.amountDue ?? 0)}
                            </p>
                          )}
                        </td>

                        <td className="py-3.5 px-5 align-top">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => openStatusModal(order)}
                            >
                              <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
                              <span>{isFinal && order.paymentStatus === 'PAID' ? 'Detail' : 'Ubah Status'}</span>
                            </Button>

                            <a
                              href={buildQuickWaUrl(order)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-green-600 bg-white text-green-700 hover:bg-green-50 text-[13px] font-semibold transition-all"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Kirim WA</span>
                            </a>

                            <Link
                              to={`/nota/${order.id}`}
                              className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 text-[13px] font-semibold transition-all"
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-500" />
                              <span>Lihat Nota</span>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* List Mobile */}
          <div className="md:hidden divide-y divide-slate-200">
            {isLoading ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Memuat data pesanan...
              </div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Tidak ada pesanan yang cocok dengan filter saat ini.
              </div>
            ) : (
              items.map((order) => {
                const statusBadge = getStatusBadgeForOrder(order);
                return (
                  <div key={order.id} className="p-4 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 tabular-nums">
                          #{order.orderCode}
                        </p>
                        <p className="text-sm font-semibold text-slate-800 mt-0.5">
                          {order.customerName}
                        </p>
                        <p className="text-xs text-slate-500">{order.serviceSummary}</p>
                        {order.statusReason && (
                          <p className="text-[11px] text-slate-500 mt-0.5 italic">
                            Alasan: {order.statusReason}
                          </p>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="text-base font-bold text-slate-900 tabular-nums">
                          {formatRupiah(order.totalPrice)}
                        </p>
                        <div className="flex items-center justify-end gap-1 mt-1 flex-wrap">
                          <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                          <Badge variant={order.paymentStatus === 'PAID' ? 'success' : 'warning'}>
                            {order.paymentStatus === 'PAID' ? 'Lunas' : 'Belum'}
                          </Badge>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <Button variant="secondary" size="sm" onClick={() => openStatusModal(order)}>
                        Status
                      </Button>
                      <a
                        href={buildQuickWaUrl(order)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1 h-9 px-2 rounded-lg border border-green-600 text-green-700 text-xs font-semibold"
                      >
                        Kirim WA
                      </a>
                      <Link
                        to={`/nota/${order.id}`}
                        className="inline-flex items-center justify-center gap-1 h-9 px-2 rounded-lg border border-slate-300 text-slate-800 text-xs font-semibold"
                      >
                        Lihat Nota
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer Pagination Backend */}
          <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap text-xs text-slate-500">
            <span className="tabular-nums">
              Menampilkan {items.length} dari {totalItems} pesanan (Halaman {page} dari {totalPages})
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="w-8 h-8 rounded-lg border border-slate-300 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 font-semibold text-slate-700 tabular-nums">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages || isLoading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="w-8 h-8 rounded-lg border border-slate-300 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Ubah Status & Pelunasan (CS042-122) */}
      {editingOrder && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-lg p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 tabular-nums">
                  Ubah status · #{editingOrder.orderCode}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingOrder.customerName} · Status saat ini:{' '}
                  <strong className="text-slate-700">
                    {BACKEND_STATUS_META[editingCurrentStatus].label}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingModal}
                onClick={() => setEditingOrder(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start justify-between gap-2 text-xs text-rose-800"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
                {modalCanRetry && (
                  <button
                    type="button"
                    onClick={() => void handleSaveStatusModal()}
                    className="shrink-0 font-semibold text-rose-700 underline"
                  >
                    Coba Lagi
                  </button>
                )}
              </div>
            )}

            {/* Pilihan Transisi Status */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-600">Pilih status tujuan</p>
              {editingIsFinal ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                  Pesanan sudah berstatus final (
                  <strong>{BACKEND_STATUS_META[editingCurrentStatus].label}</strong>) sehingga
                  status cucian tidak dapat diubah lagi.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {/* Tetap di status sekarang (berguna bila hanya ingin mencatat pelunasan) */}
                  <button
                    type="button"
                    disabled={isSavingModal}
                    onClick={() => {
                      setModalStatus(editingCurrentStatus);
                      setModalError(null);
                    }}
                    className={cn(
                      'h-9 px-3.5 rounded-full border text-[13px] font-semibold inline-flex items-center gap-1.5 transition-all',
                      modalStatus === editingCurrentStatus
                        ? 'bg-slate-800 border-slate-800 text-white'
                        : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                    )}
                  >
                    <span>Tetap: {BACKEND_STATUS_META[editingCurrentStatus].label}</span>
                  </button>

                  {editingAllowedNext.map((nextStatus) => {
                    const active = modalStatus === nextStatus;
                    const undo = isUndoTransition(editingCurrentStatus, nextStatus);
                    const isCancel = nextStatus === 'CANCELLED';
                    const disabledCancel = isCancel && !canCancelEditing;

                    return (
                      <button
                        key={nextStatus}
                        type="button"
                        disabled={isSavingModal || disabledCancel}
                        title={
                          disabledCancel
                            ? 'Pesanan yang sudah dibayar tidak dapat dibatalkan.'
                            : undefined
                        }
                        onClick={() => {
                          setModalStatus(nextStatus);
                          setModalError(null);
                          if (nextStatus === 'READY') setSendStatusWa(true);
                          if (isCancel) setMarkPaidInModal(false);
                        }}
                        className={cn(
                          'h-9 px-3.5 rounded-full border text-[13px] font-semibold inline-flex items-center gap-1.5 transition-all disabled:opacity-45 disabled:cursor-not-allowed',
                          active
                            ? isCancel
                              ? 'bg-rose-600 border-rose-600 text-white'
                              : 'bg-brand-600 border-brand-600 text-white'
                            : isCancel
                            ? 'bg-white border-rose-300 text-rose-700 hover:bg-rose-50'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        )}
                      >
                        {isCancel ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : undo ? (
                          <RotateCcw className="w-3.5 h-3.5" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {undo
                            ? `Undo -> ${BACKEND_STATUS_META[nextStatus].label}`
                            : isCancel
                            ? 'Batalkan'
                            : BACKEND_STATUS_META[nextStatus].label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {modalFieldErrors.order_status && (
                <p className="text-xs text-rose-600">{modalFieldErrors.order_status}</p>
              )}

              {!editingIsFinal && !canCancelEditing && (
                <p className="text-[11px] text-slate-500">
                  Opsi Batalkan dinonaktifkan karena pesanan sudah menerima pembayaran{' '}
                  {formatRupiah(editingAmountPaid)}.
                </p>
              )}
            </div>

            {/* Alasan Perubahan / Pembatalan (opsional, maks 255 karakter) */}
            {!editingIsFinal && modalStatus !== editingCurrentStatus && (
              <div className="space-y-1">
                <label
                  htmlFor="status-reason-input"
                  className="text-xs font-semibold text-slate-600 block"
                >
                  Alasan / catatan status{' '}
                  {modalStatus === 'CANCELLED' ? '(disarankan saat membatalkan)' : '(opsional)'}
                </label>
                <input
                  id="status-reason-input"
                  type="text"
                  maxLength={255}
                  disabled={isSavingModal}
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder={
                    modalStatus === 'CANCELLED'
                      ? 'Contoh: Pelanggan membatalkan sebelum dicuci'
                      : 'Contoh: Salah klik status / diambil keluarga pelanggan'
                  }
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:border-brand-600"
                />
                {modalFieldErrors.reason && (
                  <p className="text-xs text-rose-600">{modalFieldErrors.reason}</p>
                )}
              </div>
            )}

            {/* Pelunasan Nyata (POST /api/v1/transactions) */}
            {editingOrder.paymentStatus === 'UNPAID' &&
              editingCurrentStatus !== 'CANCELLED' &&
              modalStatus !== 'CANCELLED' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={markPaidInModal}
                      disabled={isSavingModal}
                      onChange={(e) => {
                        setMarkPaidInModal(e.target.checked);
                        if (e.target.checked) setAllowUnpaidCompletion(false);
                      }}
                      className="sr-only"
                    />
                    <span
                      className={cn(
                        'w-5 h-5 rounded-[5px] flex items-center justify-center shrink-0',
                        markPaidInModal
                          ? 'bg-green-700 border-2 border-green-700 text-white'
                          : 'bg-white border-2 border-slate-300'
                      )}
                    >
                      {markPaidInModal && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                    </span>
                    <span className="text-sm font-semibold text-slate-800">
                      Catat pelunasan sekarang ({formatRupiah(editingAmountDue)})
                    </span>
                  </label>

                  {markPaidInModal && (
                    <div className="grid grid-cols-3 gap-2">
                      {(['CASH', 'QRIS', 'BCA_TRANSFER'] as const).map((method) => (
                        <button
                          key={method}
                          type="button"
                          disabled={isSavingModal}
                          onClick={() => setModalPaymentMethod(method)}
                          className={cn(
                            'h-9 rounded-lg border text-xs font-semibold transition-all',
                            modalPaymentMethod === method
                              ? 'bg-green-700 border-green-700 text-white'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                          )}
                        >
                          {getPaymentMethodLabel(method)}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Khusus OWNER: izin selesaikan walau belum lunas (disembunyikan untuk STAFF) */}
                  {isOwner && modalStatus === 'COMPLETED' && !markPaidInModal && (
                    <label className="flex items-start gap-2.5 cursor-pointer select-none pt-1 border-t border-slate-200">
                      <input
                        type="checkbox"
                        checked={allowUnpaidCompletion}
                        disabled={isSavingModal}
                        onChange={(e) => setAllowUnpaidCompletion(e.target.checked)}
                        className="sr-only"
                      />
                      <span
                        className={cn(
                          'w-5 h-5 rounded-[5px] flex items-center justify-center shrink-0 mt-0.5',
                          allowUnpaidCompletion
                            ? 'bg-amber-600 border-2 border-amber-600 text-white'
                            : 'bg-white border-2 border-slate-300'
                        )}
                      >
                        {allowUnpaidCompletion && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                      </span>
                      <span className="text-xs text-amber-900 leading-[18px]">
                        <strong className="inline-flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
                          Khusus Pemilik:
                        </strong>{' '}
                        Selesaikan pesanan walau belum lunas (piutang tetap tercatat).
                      </span>
                    </label>
                  )}

                  {!isOwner && modalStatus === 'COMPLETED' && !markPaidInModal && (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      Pesanan belum lunas. Centang pelunasan di atas terlebih dahulu sebelum menandai
                      Selesai (pengecualian belum lunas khusus Pemilik).
                    </p>
                  )}
                </div>
              )}

            {/* Opsi Kirim Notifikasi WhatsApp */}
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={sendStatusWa}
                disabled={isSavingModal}
                onChange={(e) => setSendStatusWa(e.target.checked)}
                className="sr-only"
              />
              <span
                className={cn(
                  'w-5 h-5 rounded-[5px] flex items-center justify-center shrink-0',
                  sendStatusWa
                    ? 'bg-brand-600 border-2 border-brand-600 text-white'
                    : 'bg-white border-2 border-slate-300'
                )}
              >
                {sendStatusWa && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
              </span>
              <span className="text-sm text-slate-700">
                Buka tautan WhatsApp pelanggan setelah tersimpan
              </span>
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                variant="secondary"
                size="md"
                disabled={isSavingModal}
                onClick={() => setEditingOrder(null)}
              >
                Tutup
              </Button>
              <Button
                variant={modalStatus === 'CANCELLED' ? 'danger' : 'primary'}
                size="md"
                disabled={
                  isSavingModal ||
                  (editingIsFinal && !(editingOrder.paymentStatus === 'UNPAID' && markPaidInModal))
                }
                onClick={() => void handleSaveStatusModal()}
              >
                {isSavingModal ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>Simpan Perubahan</span>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default OrdersPage;
