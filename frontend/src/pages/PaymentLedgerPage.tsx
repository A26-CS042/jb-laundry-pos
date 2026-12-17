import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  List,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Checkbox } from '../components/ui/checkbox';
import { Drawer } from '../components/ui/drawer';
import { Input } from '../components/ui/input';
import { RowMenu } from '../components/ui/row-menu';
import { Segmented } from '../components/ui/segmented';
import { Skeleton, SkeletonRegion } from '../components/ui/skeleton';
import { StatusDot } from '../components/ui/status';
import { useApp } from '../context/AppContext';
import { ApiErrorShape } from '../lib/axios';
import { cn } from '../lib/utils';
import { fetchTransactionsLedger } from '../services/posApi';
import {
  PaymentMethod,
  TransactionLedgerItem,
  TransactionsListMeta,
} from '../types/pos';
import { formatRupiah, getPaymentMethodLabel } from '../utils/format';
import { backendStatusMeta } from '../utils/orderStatus';
import {
  countIsoDaysInclusive,
  formatIsoDateShortId,
  formatPaidAtWib,
  getWibTodayIso,
  MAX_LEDGER_RANGE_DAYS,
  shiftIsoDate,
} from '../utils/transactions';

type MethodFilter = 'ALL' | PaymentMethod;
type DatePreset = 'ALL' | 'TODAY' | '7D' | '30D' | 'CUSTOM';

const PAGE_SIZE = 20;
const LEDGER_FETCH_LIMIT = 100;
const LEDGER_MAX_PAGES = 20;
const AUTO_REFRESH_INTERVAL_MS = 10 * 60 * 1000;

let ledgerCache: {
  userId: string | null;
  items: TransactionLedgerItem[];
  fetchedAt: number;
} | null = null;

async function fetchAllLedgerTransactions(): Promise<TransactionLedgerItem[]> {
  const first = await fetchTransactionsLedger({
    page: 1,
    limit: LEDGER_FETCH_LIMIT,
    include_cancelled: true,
  });

  const totalPages = Math.min(Math.max(1, first.meta.total_pages), LEDGER_MAX_PAGES);
  if (totalPages <= 1) {
    return first.items;
  }

  const pageRequests: Array<Promise<TransactionLedgerItem[]>> = [];
  for (let p = 2; p <= totalPages; p += 1) {
    pageRequests.push(
      fetchTransactionsLedger({
        page: p,
        limit: LEDGER_FETCH_LIMIT,
        include_cancelled: true,
      }).then((res) => res.items)
    );
  }

  const restPages = await Promise.all(pageRequests);
  const seen = new Set<string>();
  const combined: TransactionLedgerItem[] = [];
  for (const item of [...first.items, ...restPages.flat()]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    combined.push(item);
  }
  return combined;
}

const METHOD_OPTIONS: ReadonlyArray<{ value: MethodFilter; label: string }> = [
  { value: 'ALL', label: 'Semua' },
  { value: 'CASH', label: 'Tunai' },
  { value: 'QRIS', label: 'QRIS' },
  { value: 'BCA_TRANSFER', label: 'Transfer BCA' },
];

const SELECT_CLASS =
  'h-11 w-full min-w-0 rounded-full sm:w-auto border border-field bg-white pl-3.5 pr-8 text-[13px] font-semibold text-ink-2 transition-[border-color] duration-150 ease-out hover:border-ink-3 focus-visible:border-brand-600';

function parseMethodParam(raw: string | null): MethodFilter {
  if (raw === 'CASH' || raw === 'QRIS' || raw === 'BCA_TRANSFER') return raw;
  return 'ALL';
}

function getRecorderRoleLabel(role?: string | null): string {
  if (role === 'OWNER') return 'Pemilik';
  if (role === 'STAFF') return 'Kasir';
  return 'Sistem';
}

function getPaymentAllocationLabel(tx: TransactionLedgerItem): {
  label: string;
  tone: 'done' | 'warning';
} {
  if (tx.amount < tx.order.total_price || tx.order.payment_status === 'UNPAID') {
    return {
      label: tx.order.payment_status === 'PAID' ? 'Cicilan (Order Lunas)' : 'Cicilan / DP',
      tone: tx.order.payment_status === 'PAID' ? 'done' : 'warning',
    };
  }
  return { label: 'Lunas penuh', tone: 'done' };
}

export function PaymentLedgerPage(): JSX.Element {
  const [searchParams] = useSearchParams();
  const { user } = useApp();

  const initialFrom = searchParams.get('from');
  const initialTo = searchParams.get('to');
  const hasInitialDates = Boolean(initialFrom || initialTo);
  const initialQ = searchParams.get('q') ?? '';

  const [searchInput, setSearchInput] = useState<string>(initialQ);
  const [methodFilter, setMethodFilter] = useState<MethodFilter>(() =>
    parseMethodParam(searchParams.get('payment_method'))
  );
  const [datePreset, setDatePreset] = useState<DatePreset>(hasInitialDates ? 'CUSTOM' : 'ALL');
  const [customFrom, setCustomFrom] = useState<string>(
    () => initialFrom || initialTo || shiftIsoDate(getWibTodayIso(), -6)
  );
  const [customTo, setCustomTo] = useState<string>(
    () => initialTo || initialFrom || getWibTodayIso()
  );
  const [orderIdFilter, setOrderIdFilter] = useState<string>(() => searchParams.get('order_id') ?? '');
  const [onlyMine, setOnlyMine] = useState<boolean>(() => searchParams.get('mine') === 'true');
  const [includeCancelled, setIncludeCancelled] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);

  const currentUserId = user.id ?? null;
  const hasFreshCache = Boolean(
    ledgerCache &&
      ledgerCache.userId === currentUserId &&
      Date.now() - ledgerCache.fetchedAt < AUTO_REFRESH_INTERVAL_MS
  );

  const [allItems, setAllItems] = useState<TransactionLedgerItem[]>(() =>
    hasFreshCache && ledgerCache ? ledgerCache.items : []
  );
  const allItemsRef = useRef<TransactionLedgerItem[]>(allItems);
  allItemsRef.current = allItems;
  const fetchSeqRef = useRef<number>(0);

  const [isLoading, setIsLoading] = useState<boolean>(() => !hasFreshCache);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [listError, setListError] = useState<{ statusCode: number; message: string } | null>(null);
  const [selectedTx, setSelectedTx] = useState<TransactionLedgerItem | null>(null);

  const normalizedQuery = searchInput.trim().slice(0, 100);

  const dateValidationError = useMemo(() => {
    if (datePreset !== 'CUSTOM') return null;
    if (!customFrom || !customTo) return 'Pilih tanggal mulai dan tanggal akhir.';
    if (customFrom > customTo) return 'Tanggal mulai tidak boleh melewati tanggal selesai.';
    if (countIsoDaysInclusive(customFrom, customTo) > MAX_LEDGER_RANGE_DAYS) {
      return `Rentang tanggal maksimal ${MAX_LEDGER_RANGE_DAYS} hari.`;
    }
    return null;
  }, [datePreset, customFrom, customTo]);

  const loadAllTransactions = useCallback(
    async (options?: { force?: boolean; background?: boolean }) => {
      const force = Boolean(options?.force);
      const background = Boolean(options?.background);

      if (
        !force &&
        ledgerCache &&
        ledgerCache.userId === currentUserId &&
        Date.now() - ledgerCache.fetchedAt < AUTO_REFRESH_INTERVAL_MS
      ) {
        setAllItems(ledgerCache.items);
        setIsLoading(false);
        setListError(null);
        return;
      }

      const seq = ++fetchSeqRef.current;
      if (background || allItemsRef.current.length > 0) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      if (!background) {
        setListError(null);
      }

      try {
        const loaded = await fetchAllLedgerTransactions();
        if (seq !== fetchSeqRef.current) return;
        ledgerCache = {
          userId: currentUserId,
          items: loaded,
          fetchedAt: Date.now(),
        };
        setAllItems(loaded);
        setListError(null);
      } catch (err: unknown) {
        if (seq !== fetchSeqRef.current) return;
        const apiErr = err as ApiErrorShape;
        if (apiErr?.statusCode === 401) return;
        if (!background || allItemsRef.current.length === 0) {
          setListError({
            statusCode: apiErr?.statusCode ?? 503,
            message: apiErr?.message || 'Gagal memuat riwayat pembayaran dari server.',
          });
        }
      } finally {
        if (seq === fetchSeqRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [currentUserId]
  );

  useEffect(() => {
    void loadAllTransactions({ force: false });
  }, [loadAllTransactions]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      void loadAllTransactions({ force: true, background: true });
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [loadAllTransactions]);

  const filteredItems = useMemo(() => {
    if (datePreset === 'CUSTOM' && dateValidationError) {
      return [];
    }

    const today = getWibTodayIso();
    let dateBounds: { from: string; to: string } | null = null;
    if (datePreset === 'TODAY') {
      dateBounds = { from: today, to: today };
    } else if (datePreset === '7D') {
      dateBounds = { from: shiftIsoDate(today, -6), to: today };
    } else if (datePreset === '30D') {
      dateBounds = { from: shiftIsoDate(today, -29), to: today };
    } else if (datePreset === 'CUSTOM' && !dateValidationError) {
      dateBounds = { from: customFrom, to: customTo };
    }

    const queryLower = normalizedQuery.toLowerCase();
    const cleanCodeQuery = queryLower.replace(/^#\s*/, '');

    return allItems.filter((tx) => {
      if (!includeCancelled && tx.order.order_status === 'CANCELLED') return false;
      if (methodFilter !== 'ALL' && tx.payment_method !== methodFilter) return false;
      if (orderIdFilter && tx.order_id !== orderIdFilter) return false;
      if (onlyMine && user.id && tx.recorded_by !== user.id) return false;

      if (dateBounds) {
        const paidDate = new Date(tx.paid_at);
        if (Number.isNaN(paidDate.getTime())) return false;
        const paidIso = getWibTodayIso(paidDate);
        if (paidIso < dateBounds.from || paidIso > dateBounds.to) return false;
      }

      if (queryLower) {
        const orderCode = tx.order.order_code.toLowerCase();
        const trackingCode = (tx.order.tracking_code ?? '').toLowerCase();
        const customerName = tx.order.customer_name.toLowerCase();
        const notes = (tx.notes ?? '').toLowerCase();
        const matched =
          orderCode.includes(cleanCodeQuery) ||
          trackingCode.includes(cleanCodeQuery) ||
          customerName.includes(queryLower) ||
          notes.includes(queryLower);
        if (!matched) return false;
      }

      return true;
    });
  }, [
    allItems,
    includeCancelled,
    methodFilter,
    orderIdFilter,
    onlyMine,
    user.id,
    datePreset,
    dateValidationError,
    customFrom,
    customTo,
    normalizedQuery,
  ]);

  const meta = useMemo<TransactionsListMeta>(() => {
    const total = filteredItems.length;
    const total_pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const total_amount = filteredItems.reduce((sum, tx) => sum + tx.amount, 0);
    return {
      page: Math.min(page, total_pages),
      limit: PAGE_SIZE,
      total,
      total_pages,
      total_amount,
    };
  }, [filteredItems, page]);

  const safePage = meta.page;

  const items = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredItems.slice(start, start + PAGE_SIZE);
  }, [filteredItems, safePage]);

  const resetFilters = (): void => {
    setSearchInput('');
    setMethodFilter('ALL');
    setDatePreset('ALL');
    setOrderIdFilter('');
    setOnlyMine(false);
    setIncludeCancelled(false);
    setPage(1);
  };

  const hasActiveFilter =
    Boolean(normalizedQuery) ||
    methodFilter !== 'ALL' ||
    datePreset !== 'ALL' ||
    Boolean(orderIdFilter) ||
    onlyMine ||
    includeCancelled;

  const activeScopeSummary = useMemo(() => {
    const parts: string[] = [];
    if (datePreset === 'TODAY') parts.push('Hari ini (WIB)');
    else if (datePreset === '7D') parts.push('7 hari terakhir');
    else if (datePreset === '30D') parts.push('30 hari terakhir');
    else if (datePreset === 'CUSTOM' && !dateValidationError) {
      parts.push(
        customFrom === customTo
          ? formatIsoDateShortId(customFrom)
          : `${formatIsoDateShortId(customFrom)} s/d ${formatIsoDateShortId(customTo)}`
      );
    } else {
      parts.push('Semua tanggal');
    }

    parts.push(methodFilter === 'ALL' ? 'Semua metode' : getPaymentMethodLabel(methodFilter));
    if (onlyMine && user.id) parts.push(`Dicatat oleh ${user.name}`);
    if (includeCancelled) parts.push('Termasuk pesanan dibatalkan');
    return parts.join(' · ');
  }, [datePreset, dateValidationError, customFrom, customTo, methodFilter, onlyMine, user.id, user.name, includeCancelled]);

  const rowMenuItems = (tx: TransactionLedgerItem) => [
    {
      label: 'Lihat nota digital',
      icon: <ExternalLink aria-hidden="true" />,
      href: `/nota/${tx.order_id}`,
    },
    {
      label: 'Buka di Daftar Pesanan',
      icon: <List aria-hidden="true" />,
      href: `/pesanan?q=${encodeURIComponent(tx.order.order_code)}`,
    },
  ];

  const listSkeleton = (
    <SkeletonRegion label="Memuat riwayat pembayaran" className="divide-y divide-ink/[0.06]">
      {[0, 1, 2, 3, 4].map((row) => (
        <div key={row} className="flex items-center gap-6 px-5 py-5 sm:px-6">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="hidden h-4 w-24 md:block" />
          <Skeleton className="h-9 w-24 rounded-full" />
        </div>
      ))}
    </SkeletonRegion>
  );

  const emptyState = (
    <div className="px-6 py-14 text-center">
      <p className="text-section font-bold text-ink">
        {hasActiveFilter ? 'Tidak ada pembayaran yang cocok' : 'Belum ada pembayaran tercatat'}
      </p>
      <p className="mx-auto mt-1 max-w-[46ch] text-ui text-ink-3">
        {hasActiveFilter
          ? 'Coba ubah rentang tanggal, kata kunci, atau tampilkan semua metode pembayaran.'
          : 'Pembayaran tunai, QRIS, maupun transfer BCA yang masuk akan langsung tercatat di sini.'}
      </p>
      {hasActiveFilter ? (
        <Button variant="secondary" onClick={resetFilters} className="mt-5">
          <RotateCcw aria-hidden="true" />
          Reset filter
        </Button>
      ) : (
        <Link
          to="/kasir"
          className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-brand-600 px-5 text-[15px] font-semibold text-white transition-colors duration-150 ease-out hover:bg-brand-700 [&_svg]:size-[18px]"
        >
          <Plus aria-hidden="true" />
          Buka kasir
        </Link>
      )}
    </div>
  );

  const selectedPaidTime = selectedTx ? formatPaidAtWib(selectedTx.paid_at) : null;
  const selectedOrderStatus = selectedTx
    ? backendStatusMeta(selectedTx.order.order_status, 'WALK_IN')
    : null;
  const selectedAllocation = selectedTx ? getPaymentAllocationLabel(selectedTx) : null;

  return (
    <AppShell
      pageTitle="Riwayat Pembayaran"
      pageSubtitle="Catatan seluruh kas masuk dan cicilan, diurutkan dari pembayaran terbaru"
      headerRight={
        <>
          <Button
            variant="secondary"
            disabled={isLoading || isRefreshing}
            onClick={() => void loadAllTransactions({ force: true })}
          >
            <RefreshCw
              aria-hidden="true"
              className={cn((isLoading || isRefreshing) && 'motion-safe:animate-spin')}
            />
            Refresh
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
        <Button
          variant="secondary"
          size="sm"
          disabled={isLoading || isRefreshing}
          onClick={() => void loadAllTransactions({ force: true })}
          aria-label="Refresh riwayat pembayaran"
          className="size-11 px-0"
        >
          <RefreshCw
            aria-hidden="true"
            className={cn((isLoading || isRefreshing) && 'motion-safe:animate-spin')}
          />
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-surface border border-transparent bg-white p-5 shadow-ring">
            <p className="text-caption font-semibold text-ink-3">Total Kas Masuk (Filter Aktif)</p>
            <p className="mt-1.5 text-[26px] font-bold leading-tight tabular-nums text-ink">
              {formatRupiah(meta.total_amount)}
            </p>
            <p className="mt-1 text-caption text-ink-3">Dijumlahkan dari seluruh halaman yang cocok</p>
          </div>

          <div className="rounded-surface border border-transparent bg-white p-5 shadow-ring">
            <p className="text-caption font-semibold text-ink-3">Jumlah Pembayaran</p>
            <p className="mt-1.5 text-[26px] font-bold leading-tight tabular-nums text-ink">
              {meta.total} pembayaran
            </p>
            <p className="mt-1 text-caption text-ink-3">
              {includeCancelled ? 'Termasuk pesanan dibatalkan' : 'Pesanan dibatalkan disembunyikan'}
            </p>
          </div>

          <div className="rounded-surface border border-transparent bg-white p-5 shadow-ring">
            <p className="text-caption font-semibold text-ink-3">Cakupan Tampilan</p>
            <p className="mt-1.5 text-ui font-bold text-ink">{activeScopeSummary}</p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 inline-flex min-h-8 items-center gap-1 text-caption font-bold text-brand-700 underline-offset-4 hover:underline [&_svg]:size-3.5"
              >
                <RotateCcw aria-hidden="true" />
                Reset semua filter
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-full lg:w-[300px]">
              <label htmlFor="ledger-search" className="sr-only">
                Cari pembayaran
              </label>
              <Input
                id="ledger-search"
                type="search"
                maxLength={100}
                value={searchInput}
                onChange={(event) => {
                  setSearchInput(event.target.value);
                  setPage(1);
                }}
                placeholder="Cari no. nota, nama pelanggan, atau catatan"
                leadingIcon={<Search />}
              />
            </div>

            <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <Segmented
                value={methodFilter}
                onChange={(value) => {
                  setMethodFilter(value);
                  setPage(1);
                }}
                options={METHOD_OPTIONS}
                ariaLabel="Filter metode pembayaran"
                layoutId="ledger-method-indicator"
                size="sm"
              />

              <select
                value={datePreset}
                onChange={(event) => {
                  setDatePreset(event.target.value as DatePreset);
                  setPage(1);
                }}
                aria-label="Rentang tanggal pembayaran"
                className={SELECT_CLASS}
              >
                <option value="ALL">Semua tanggal</option>
                <option value="TODAY">Hari ini</option>
                <option value="7D">7 hari terakhir</option>
                <option value="30D">30 hari terakhir</option>
                <option value="CUSTOM">Pilih tanggal…</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {user.id && (
              <Checkbox
                checked={onlyMine}
                onChange={(checked) => {
                  setOnlyMine(checked);
                  setPage(1);
                }}
              >
                Hanya transaksi saya ({user.name})
              </Checkbox>
            )}

            <Checkbox
              checked={includeCancelled}
              onChange={(checked) => {
                setIncludeCancelled(checked);
                setPage(1);
              }}
            >
              Sertakan pesanan dibatalkan
            </Checkbox>

            {orderIdFilter && (
              <button
                type="button"
                onClick={() => {
                  setOrderIdFilter('');
                  setPage(1);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-50 px-3 text-caption font-semibold text-brand-700 transition-colors duration-150 ease-out hover:bg-brand-100 [&_svg]:size-3.5"
              >
                Filter satu pesanan aktif
                <X aria-hidden="true" />
              </button>
            )}
          </div>

          {datePreset === 'CUSTOM' && (
            <div className="flex flex-wrap items-end gap-4 rounded-surface border border-transparent bg-white p-4 shadow-ring">
              {[
                {
                  id: 'ledger-from',
                  label: 'Dari tanggal (WIB)',
                  value: customFrom,
                  set: setCustomFrom,
                  min: '',
                  max: customTo,
                },
                {
                  id: 'ledger-to',
                  label: 'Sampai tanggal (WIB)',
                  value: customTo,
                  set: setCustomTo,
                  min: customFrom,
                  max: '',
                },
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
              {dateValidationError && (
                <p role="alert" className="pb-2.5 text-ui font-semibold text-danger">
                  {dateValidationError}
                </p>
              )}
            </div>
          )}
        </div>

        {listError && (
          <div
            role="alert"
            className="flex flex-col gap-3 overflow-hidden rounded-inset bg-danger-soft px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5 text-danger">
              <AlertCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-ui font-bold">Riwayat pembayaran gagal dimuat</p>
                <p className="mt-0.5 break-words [overflow-wrap:anywhere] text-ui">{listError.message}</p>
              </div>
            </div>
            <Button
              variant="danger"
              size="sm"
              disabled={isLoading || isRefreshing}
              className="shrink-0 self-start sm:self-center"
              onClick={() => void loadAllTransactions({ force: true })}
            >
              <RefreshCw
                aria-hidden="true"
                className={cn((isLoading || isRefreshing) && 'motion-safe:animate-spin')}
              />
              Coba lagi
            </Button>
          </div>
        )}

        <div className="rounded-surface border border-transparent bg-white shadow-ring">
          {isLoading && allItems.length === 0 ? (
            listSkeleton
          ) : items.length === 0 ? (
            emptyState
          ) : (
            <>
              <table className="hidden w-full border-collapse text-left md:table">
                <thead>
                  <tr className="text-caption font-semibold text-ink-3">
                    <th scope="col" className="px-6 pb-3 pt-4 font-semibold">
                      Waktu bayar
                    </th>
                    <th scope="col" className="px-3 pb-3 pt-4 font-semibold">
                      Nota · Pelanggan
                    </th>
                    <th scope="col" className="px-3 pb-3 pt-4 font-semibold">
                      Metode &amp; catatan
                    </th>
                    <th scope="col" className="hidden px-3 pb-3 pt-4 font-semibold lg:table-cell">
                      Pencatat
                    </th>
                    <th scope="col" className="px-3 pb-3 pt-4 text-right font-semibold">
                      Nominal
                    </th>
                    <th scope="col" className="px-6 pb-3 pt-4">
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="text-ui">
                  {items.map((tx) => {
                    const paidTime = formatPaidAtWib(tx.paid_at);
                    const cancelled = tx.order.order_status === 'CANCELLED';
                    const allocation = getPaymentAllocationLabel(tx);
                    return (
                      <tr key={tx.id} className="border-t border-ink/[0.06] align-top">
                        <td className="whitespace-nowrap px-6 py-4 tabular-nums">
                          <p className="font-semibold text-ink">{paidTime.dateLabel}</p>
                          <p className="mt-0.5 text-caption text-ink-3">{paidTime.timeLabel}</p>
                        </td>
                        <td className="px-3 py-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                'font-bold tabular-nums',
                                cancelled ? 'text-ink-3 line-through' : 'text-ink'
                              )}
                            >
                              #{tx.order.order_code}
                            </span>
                            {cancelled && <Badge variant="danger">Dibatalkan</Badge>}
                          </div>
                          <p className="mt-0.5 font-semibold text-ink-2">{tx.order.customer_name}</p>
                          {tx.order.tracking_code && (
                            <p className="mt-0.5 font-mono text-caption font-semibold text-brand-700">
                              Kode Lacak: {tx.order.tracking_code}
                            </p>
                          )}
                        </td>
                        <td className="max-w-[260px] px-3 py-4">
                          <p className="font-semibold text-ink">{getPaymentMethodLabel(tx.payment_method)}</p>
                          {tx.notes ? (
                            <p className="mt-0.5 break-words text-caption text-ink-3">{tx.notes}</p>
                          ) : (
                            <p className="mt-0.5 text-caption text-ink-3">Tanpa catatan</p>
                          )}
                        </td>
                        <td className="hidden px-3 py-4 lg:table-cell">
                          <p className="font-semibold text-ink">{tx.recorder?.name ?? 'Sistem'}</p>
                          <p className="mt-0.5 text-caption text-ink-3">
                            {getRecorderRoleLabel(tx.recorder?.role)}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-4 text-right tabular-nums">
                          <p className="font-bold text-ink">{formatRupiah(tx.amount)}</p>
                          <StatusDot
                            tone={allocation.tone}
                            className="mt-1 justify-end text-caption"
                          >
                            {allocation.label}
                          </StatusDot>
                        </td>
                        <td className="px-6 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="secondary" size="sm" onClick={() => setSelectedTx(tx)}>
                              Detail
                            </Button>
                            <RowMenu
                              label={`Aksi lain untuk pembayaran #${tx.order.order_code}`}
                              items={rowMenuItems(tx)}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <ul className="divide-y divide-ink/[0.06] md:hidden">
                {items.map((tx) => {
                  const paidTime = formatPaidAtWib(tx.paid_at);
                  const cancelled = tx.order.order_status === 'CANCELLED';
                  const allocation = getPaymentAllocationLabel(tx);
                  return (
                    <li key={tx.id} className="px-5 py-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                'text-caption font-bold tabular-nums',
                                cancelled ? 'text-ink-3 line-through' : 'text-ink-2'
                              )}
                            >
                              #{tx.order.order_code}
                            </span>
                            {cancelled && <Badge variant="danger">Dibatalkan</Badge>}
                          </div>
                          <p className="mt-0.5 font-bold text-ink">{tx.order.customer_name}</p>
                          <p className="mt-0.5 text-caption tabular-nums text-ink-3">
                            {paidTime.fullLabel} · {getPaymentMethodLabel(tx.payment_method)}
                          </p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <p className="text-section font-bold text-ink">{formatRupiah(tx.amount)}</p>
                          <StatusDot tone={allocation.tone} className="mt-0.5 justify-end text-caption">
                            {allocation.label}
                          </StatusDot>
                        </div>
                      </div>

                      {tx.notes && (
                        <p className="mt-2 break-words text-caption text-ink-2">{tx.notes}</p>
                      )}

                      <div className="mt-3 flex items-center justify-between gap-3">
                        <span className="truncate text-caption text-ink-3">
                          Dicatat: {tx.recorder?.name ?? 'Sistem'}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button variant="secondary" size="sm" onClick={() => setSelectedTx(tx)}>
                            Detail
                          </Button>
                          <RowMenu
                            label={`Aksi lain untuk pembayaran #${tx.order.order_code}`}
                            items={rowMenuItems(tx)}
                          />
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
              {items.length} dari {meta.total} pembayaran
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Halaman sebelumnya"
                disabled={safePage <= 1 || isLoading}
                onClick={() => setPage(Math.max(1, safePage - 1))}
                className="flex size-10 items-center justify-center rounded-full text-ink-2 transition-colors duration-150 ease-out hover:bg-canvas disabled:opacity-35 [&_svg]:size-[18px]"
              >
                <ChevronLeft />
              </button>
              <span className="px-2 font-semibold tabular-nums text-ink-2">
                {safePage} / {Math.max(1, meta.total_pages)}
              </span>
              <button
                type="button"
                aria-label="Halaman berikutnya"
                disabled={safePage >= Math.max(1, meta.total_pages) || isLoading}
                onClick={() => setPage(Math.min(Math.max(1, meta.total_pages), safePage + 1))}
                className="flex size-10 items-center justify-center rounded-full text-ink-2 transition-colors duration-150 ease-out hover:bg-canvas disabled:opacity-35 [&_svg]:size-[18px]"
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        </div>
      </div>

      <Drawer
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        title={selectedTx ? `Detail Pembayaran · #${selectedTx.order.order_code}` : ''}
        description={
          selectedTx && selectedPaidTime
            ? `${selectedTx.order.customer_name} · ${selectedPaidTime.fullLabel}`
            : undefined
        }
        footer={
          selectedTx ? (
            <>
              <Button variant="ghost" onClick={() => setSelectedTx(null)}>
                Tutup
              </Button>
              <Link
                to={`/pesanan?q=${encodeURIComponent(selectedTx.order.order_code)}`}
                onClick={() => setSelectedTx(null)}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-ink/[0.06] px-5 text-[15px] font-semibold text-ink transition-colors duration-150 ease-out hover:bg-ink/[0.1] [&_svg]:size-[18px]"
              >
                <List aria-hidden="true" />
                Buka pesanan
              </Link>
              <Link
                to={`/nota/${selectedTx.order_id}`}
                onClick={() => setSelectedTx(null)}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-brand-600 px-5 text-[15px] font-semibold text-white transition-colors duration-150 ease-out hover:bg-brand-700 [&_svg]:size-[18px]"
              >
                <ExternalLink aria-hidden="true" />
                Lihat nota
              </Link>
            </>
          ) : undefined
        }
      >
        {selectedTx && selectedPaidTime && selectedOrderStatus && selectedAllocation && (
          <div className="flex flex-col gap-5">
            <div className="rounded-inset bg-canvas p-4">
              <p className="text-caption font-semibold text-ink-3">Nominal Pembayaran</p>
              <p className="mt-1 text-[28px] font-bold leading-tight tabular-nums text-ink">
                {formatRupiah(selectedTx.amount)}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <StatusDot tone={selectedAllocation.tone}>{selectedAllocation.label}</StatusDot>
                <span className="text-caption text-ink-3">·</span>
                <span className="text-caption font-semibold text-ink-2">
                  {getPaymentMethodLabel(selectedTx.payment_method)}
                </span>
              </div>
            </div>

            <dl className="divide-y divide-ink/[0.06] text-ui">
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-ink-3">Pelanggan</dt>
                <dd className="text-right font-semibold text-ink">{selectedTx.order.customer_name}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-ink-3">Nomor Nota</dt>
                <dd className="text-right font-bold tabular-nums text-ink">#{selectedTx.order.order_code}</dd>
              </div>
              {selectedTx.order.tracking_code && (
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-ink-3">Kode Lacak</dt>
                  <dd className="font-mono text-right font-semibold text-brand-700">
                    {selectedTx.order.tracking_code}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-ink-3">Total Tagihan Nota</dt>
                <dd className="text-right font-semibold tabular-nums text-ink">
                  {formatRupiah(selectedTx.order.total_price)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-ink-3">Status Pembayaran Nota</dt>
                <dd className="text-right font-semibold text-ink">
                  {selectedTx.order.payment_status === 'PAID' ? 'Sudah Lunas' : 'Belum Lunas'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-ink-3">Status Pesanan</dt>
                <dd className="text-right">
                  <StatusDot tone={selectedOrderStatus.tone}>{selectedOrderStatus.label}</StatusDot>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-ink-3">Waktu Pembayaran</dt>
                <dd className="text-right font-semibold tabular-nums text-ink">
                  {selectedPaidTime.fullLabel}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-ink-3">Dicatat Oleh</dt>
                <dd className="text-right font-semibold text-ink">
                  {selectedTx.recorder
                    ? `${selectedTx.recorder.name} (${getRecorderRoleLabel(selectedTx.recorder.role)})`
                    : 'Sistem'}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-3">
                <dt className="text-ink-3">Catatan Pembayaran</dt>
                <dd className="break-words font-medium text-ink">
                  {selectedTx.notes || 'Tidak ada catatan tambahan.'}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </Drawer>
    </AppShell>
  );
}

export default PaymentLedgerPage;
