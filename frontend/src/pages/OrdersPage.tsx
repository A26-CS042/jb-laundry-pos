import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { BackendOrderStatus, FetchOrdersParams, OrderRecord, PaymentMethod } from '../types/pos';
import {
  createTransaction,
  fetchOrderDetail,
  fetchOrdersWithMeta,
  updateOrderStatusApi,
} from '../services/posApi';
import { formatRupiah, getPaymentMethodLabel, toWhatsAppLink } from '../utils/format';
import { backendStatusMeta } from '../utils/orderStatus';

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

  const resetFilters = (): void => {
    setSearchInput('');
    setPaymentFilter('ALL');
    setSourceFilter('ALL');
    setStatusTab('ALL');
    setDatePreset('ALL');
    setPage(1);
  };

  const rowMenuItems = (order: OrderRecord) => [
    { label: 'Kirim status ke WhatsApp', icon: <Send aria-hidden="true" />, href: buildQuickWaUrl(order), external: true },
    { label: 'Lihat nota digital', icon: <ExternalLink aria-hidden="true" />, href: `/nota/${order.id}` },
  ];

  const sourceLabel = (order: OrderRecord): string => (order.orderSource === 'WHATSAPP' ? 'Antar-jemput' : 'Walk-in');

  const statusOf = (order: OrderRecord) => backendStatusMeta(getBackendStatus(order), order.orderSource);

  const actionLabel = (order: OrderRecord): string => {
    const isFinal = ORDER_STATUS_TRANSITIONS[getBackendStatus(order)].length === 0;
    return isFinal && order.paymentStatus === 'PAID' ? 'Detail' : 'Ubah status';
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
          <div role="alert" className="flex flex-col gap-3 rounded-inset bg-danger-soft px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-danger">
              <AlertCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <div>
                <p className="text-ui font-bold">Daftar pesanan gagal dimuat</p>
                <p className="mt-0.5 text-ui">{listError.message}</p>
              </div>
            </div>
            <Button variant="danger" size="sm" onClick={() => void loadOrders()}>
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
                        <p className="shrink-0 text-section font-bold tabular-nums text-ink">{formatRupiah(order.totalPrice)}</p>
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
              <div role="alert" className="flex items-start justify-between gap-3 rounded-inset bg-danger-soft px-4 py-3 text-ui text-danger">
                <span className="flex items-start gap-2">
                  <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {modalError}
                </span>
                {modalCanRetry && (
                  <button type="button" onClick={() => void handleSaveStatusModal()} className="shrink-0 font-bold underline">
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
                    if (checked) setAllowUnpaidCompletion(false);
                  }}
                >
                  <span className="font-semibold text-ink">Catat pelunasan sekarang</span>{' '}
                  <span className="tabular-nums">({formatRupiah(editingAmountDue)})</span>
                </Checkbox>
                {markPaidInModal && (
                  <Segmented
                    value={modalPaymentMethod}
                    onChange={(value) => setModalPaymentMethod(value as PaymentMethod)}
                    options={METHOD_OPTIONS}
                    ariaLabel="Metode pembayaran"
                    layoutId="orders-method-indicator"
                    size="sm"
                    className="w-full bg-white"
                  />
                )}
                {isOwner && modalStatus === 'COMPLETED' && !markPaidInModal && (
                  <Checkbox checked={allowUnpaidCompletion} disabled={isSavingModal} tone="warning" onChange={setAllowUnpaidCompletion}>
                    <span className="inline-flex items-center gap-1 font-semibold text-warning">
                      <ShieldAlert aria-hidden="true" className="size-4" />
                      Khusus pemilik:
                    </span>{' '}
                    selesaikan walau belum lunas (piutang tetap tercatat).
                  </Checkbox>
                )}
                {!isOwner && modalStatus === 'COMPLETED' && !markPaidInModal && (
                  <p className="text-caption font-semibold text-warning">
                    Pesanan belum lunas. Catat pelunasan dulu sebelum menandai selesai.
                  </p>
                )}
              </div>
            )}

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
