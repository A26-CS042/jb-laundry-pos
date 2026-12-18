import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Loader2,
  Printer,
  RefreshCw,
  Send,
} from 'lucide-react';
import { motion } from 'motion/react';
import { AppShell } from '../components/pos/AppShell';
import { CashReportPrintTemplate } from '../components/pos/CashReportPrintTemplate';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Segmented } from '../components/ui/segmented';
import { Skeleton, SkeletonRegion } from '../components/ui/skeleton';
import { StatusDot } from '../components/ui/status';
import { OUTLET_NAME } from '../config/outlet';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import {
  BackendCustomerChurnItem,
  CashReportData,
  ChurnRiskCustomer,
  ChurnRiskLevel,
  ChurnRiskListMeta,
  DashboardData,
  DashboardPeriod,
  OrderRecord,
  PaymentMethod,
} from '../types/pos';
import {
  formatRupiah,
  formatWeightId,
  getPaymentMethodLabel,
} from '../utils/format';
import { openWhatsAppDraft } from '../utils/waDraftLauncher';
import {
  fetchCashReport,
  fetchChurnRiskList,
  fetchDashboardLoadProjection,
  fetchDashboardRevenueTrend,
  fetchDashboardServiceDistribution,
  fetchDashboardSummary,
} from '../services/posApi';
import { getWibTodayIso, shiftIsoDate } from '../utils/transactions';
import { downloadCashReportPdf } from '../utils/pdfCashReport';

function normalizeChurnRiskLevel(raw?: string | null): ChurnRiskLevel {
  const upper = (raw || 'LOW').toUpperCase();
  if (upper === 'HIGH') return 'HIGH';
  if (upper === 'MEDIUM') return 'MEDIUM';
  return 'LOW';
}

function mapBackendChurnItem(item: BackendCustomerChurnItem): ChurnRiskCustomer {
  return {
    id: item.customer_phone,
    customerName: item.customer_name,
    customerPhone: item.customer_phone,
    customerPhoneMasked: item.customer_phone_masked,
    waNumber: item.wa_number,
    frequency: item.order_count,
    recencyHari: item.rfm.recency_hari,
    totalBelanjaRp: item.rfm.total_belanja_rp,
    totalWeightKg: item.rfm.total_berat_kg,
    churnProbability: Number(item.prediction.churn_probability ?? 0),
    riskLevel: normalizeChurnRiskLevel(item.prediction.risk_level),
    recommendedAction: item.prediction.recommended_action,
    isFallback: Boolean(item.prediction.is_fallback),
    isChurn: Boolean(item.prediction.is_churn),
    lastOrderAt: item.last_order_at,
    rfmFeatures: item.rfm,
  };
}

function createEmptyDashboardData(periodLabel: string): DashboardData {
  return {
    periodLabel,
    previousPeriodLabel: 'Tagihan Order (Omzet)',
    totalCashIn: 0,
    totalBilled: 0,
    totalOrdersCount: 0,
    totalWeightKg: 0,
    cashInDeltaLabel: `Nihil transaksi: tidak ada kas masuk pada periode ${periodLabel}.`,
    transactionCount: 0,
    avgOrdersPerDay: 0,
    avgPerOrder: 0,
    avgPerOrderNote: 'Belum ada data transaksi pada periode ini',
    unpaidTotal: 0,
    unpaidCount: 0,
    methodBreakdown: {
      CASH: { amount: 0, transactions: 0 },
      QRIS: { amount: 0, transactions: 0 },
      BCA_TRANSFER: { amount: 0, transactions: 0 },
    },
    trendSeries: [],
    peakDayLabel: 'Belum ada kas masuk pada periode ini',
    serviceDistribution: [],
    serviceInsight: 'Belum ada order aktif pada rentang tanggal yang dipilih.',
    loadProjection: [],
    loadSource: 'BASELINE',
    loadInsightTitle: 'Proyeksi beban cucian 7 hari ke depan',
    loadInsightDesc:
      'Data riwayat order belum cukup atau layanan prediksi belum tersedia untuk proyeksi 7 hari ke depan.',
    churnRisks: [],
    dailyRows: [],
    isFromBackend: false,
  };
}

const ID_SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agt',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

const DAILY_PAGE_SIZE = 7;
const RECAP_CACHE_TTL_MS = 5 * 60 * 1000;

type SummaryPayload = NonNullable<Awaited<ReturnType<typeof fetchDashboardSummary>>>;
type TrendPayload = NonNullable<Awaited<ReturnType<typeof fetchDashboardRevenueTrend>>>;
type ServiceDistPayload = NonNullable<Awaited<ReturnType<typeof fetchDashboardServiceDistribution>>>;
type LoadProjPayload = NonNullable<Awaited<ReturnType<typeof fetchDashboardLoadProjection>>>;

interface RangeCoreCacheEntry {
  summary: SummaryPayload;
  dailyTrend: TrendPayload | null;
  dist: ServiceDistPayload | null;
  fetchedAt: number;
  syncedLabel: string;
}

const rangeCoreCache = new Map<string, RangeCoreCacheEntry>();
const weeklyTrendCache = new Map<string, { trend: TrendPayload; fetchedAt: number }>();
let loadProjectionCache: { proj: LoadProjPayload; fetchedAt: number } | null = null;
const churnRiskCache = new Map<
  number,
  { items: ChurnRiskCustomer[]; meta: ChurnRiskListMeta; fetchedAt: number }
>();

function getFreshChurnCache(minRecency: number) {
  const cached = churnRiskCache.get(minRecency);
  if (cached && Date.now() - cached.fetchedAt < RECAP_CACHE_TTL_MS) {
    return cached;
  }
  return null;
}

function mapTrendSeriesFromPayload(trend: TrendPayload | null) {
  return (
    trend?.series.map((s) => ({
      label: formatShortIsoDate(s.period_start),
      dateIso: s.period_start,
      current: s.cash_in_total,
      previous: s.billed ?? s.cash_in_total,
      billed: s.billed ?? 0,
      orders: s.orders ?? 0,
      weightKg: s.weight_kg ?? 0,
      cash: s.cash,
      qris: s.qris,
      bcaTransfer: s.bca_transfer,
      transactions: s.transactions,
    })) ?? []
  );
}

function getPeakDayLabel(series: ReturnType<typeof mapTrendSeriesFromPayload>): string {
  const peakPoint = series.reduce<(typeof series)[number] | null>(
    (best, point) => (!best || point.current > best.current ? point : best),
    null
  );
  return peakPoint && peakPoint.current > 0
    ? `Puncak Kas Masuk: ${peakPoint.label} · ${formatRupiah(peakPoint.current)}`
    : 'Belum ada kas masuk pada periode ini';
}

function mapDailyRowsFromTrend(series: ReturnType<typeof mapTrendSeriesFromPayload>) {
  return series
    .slice()
    .reverse()
    .map((row) => ({
      dateLabel: row.label,
      ordersCount: row.transactions,
      cash: row.cash,
      qris: row.qris,
      bcaTransfer: row.bcaTransfer,
      total: row.current,
    }));
}

function mapServiceDistributionFromPayload(
  dist: ServiceDistPayload | null,
  periodLabel: string
) {
  const totalDistOrders =
    dist?.by_laundry_type.reduce((acc, row) => acc + row.orders, 0) || 0;
  const mappedDist =
    dist?.by_laundry_type.map((row) => ({
      code: row.code,
      name: row.name,
      orders: row.orders,
      weightKg: row.weight_kg ?? 0,
      billed: row.billed ?? 0,
      percentage:
        totalDistOrders > 0 ? Math.round((row.orders / totalDistOrders) * 100) : 0,
    })) ?? [];
  const serviceInsight =
    mappedDist.length > 0
      ? `${mappedDist[0].name} memimpin dengan ${mappedDist[0].orders} order (${mappedDist[0].percentage}%).`
      : `Belum ada order aktif pada rentang ${periodLabel}.`;
  return { mappedDist, serviceInsight };
}

function mapLoadProjectionFromPayload(proj: LoadProjPayload | null) {
  let mappedLoad: DashboardData['loadProjection'] = [];
  if (proj?.forecasts && proj.forecasts.length > 0) {
    const maxW = Math.max(...proj.forecasts.map((f) => f.Total_Berat_kg), 1);
    mappedLoad = proj.forecasts.slice(0, 7).map((f) => ({
      dayLabel: `${f.Hari.slice(0, 3)} ${formatShortIsoDate(f.Tanggal)}`,
      dateIso: f.Tanggal,
      predictedOrders: Math.round(f.Total_Transaksi),
      predictedWeightKg: Number(f.Total_Berat_kg.toFixed(1)),
      predictedRevenueRp: f.Total_Omzet_Rp ? Math.round(f.Total_Omzet_Rp) : null,
      isPeak: f.Total_Berat_kg >= maxW * 0.88 && f.Total_Berat_kg > 0,
    }));
  } else if (proj && proj.predicted_orders !== null && proj.predicted_weight_kg !== null) {
    mappedLoad = [
      {
        dayLabel: formatShortIsoDate(proj.date),
        dateIso: proj.date,
        predictedOrders: Math.round(proj.predicted_orders),
        predictedWeightKg: Number(proj.predicted_weight_kg.toFixed(1)),
        predictedRevenueRp: proj.predicted_revenue_rp ?? null,
        isPeak: true,
      },
    ];
  }
  return {
    mappedLoad,
    loadSource: (proj?.source === 'MODEL' ? 'MODEL' : 'BASELINE') as 'MODEL' | 'BASELINE',
    loadInsightTitle:
      proj?.source === 'MODEL'
        ? 'Prediksi beban harian dari Model ML aktif'
        : 'Proyeksi memakai baseline riwayat lokal',
    loadInsightDesc:
      proj?.warning ||
      'Prediksi permintaan 7 hari ke depan dari FastAPI AI/DS Service melalui Express Gateway.',
  };
}

function isoDateOffset(daysOffset: number): string {
  return shiftIsoDate(getWibTodayIso(), daysOffset);
}

function parseIsoParts(iso: string): { year: number; month: number; day: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return {
    year: Number.isFinite(y) ? y : 2026,
    month: Number.isFinite(m) ? m : 1,
    day: Number.isFinite(d) ? d : 1,
  };
}

function formatShortIsoDate(iso: string): string {
  const { month, day } = parseIsoParts(iso);
  return `${day} ${ID_SHORT_MONTHS[month - 1] ?? ''}`.trim();
}

function formatIndonesianRange(fromIso: string, toIso: string): string {
  const a = parseIsoParts(fromIso);
  const b = parseIsoParts(toIso);
  const monA = ID_SHORT_MONTHS[a.month - 1] ?? 'Jan';
  const monB = ID_SHORT_MONTHS[b.month - 1] ?? 'Jan';

  if (fromIso === toIso) return `${a.day} ${monA} ${a.year}`;
  if (a.year === b.year && a.month === b.month) return `${a.day}–${b.day} ${monA} ${a.year}`;
  if (a.year === b.year) return `${a.day} ${monA}–${b.day} ${monB} ${b.year}`;
  return `${a.day} ${monA} ${a.year}–${b.day} ${monB} ${b.year}`;
}

function countDaysInclusive(fromIso: string, toIso: string): number {
  const start = new Date(`${fromIso}T00:00:00`).getTime();
  const end = new Date(`${toIso}T00:00:00`).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 1;
  return Math.max(1, Math.round((end - start) / 86400000) + 1);
}

function formatClockWib(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(date)
    .replace(':', '.');
}

function formatGeneratedAtWib(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date);
}

function buildFallbackCashReport(
  range: { from: string; to: string; days: number; periodLabel: string },
  dashboardData: DashboardData,
  orders: OrderRecord[]
): CashReportData {
  const now = new Date();
  const methodEntries: Array<{ method: PaymentMethod; label: string }> = [
    { method: 'CASH', label: 'Tunai' },
    { method: 'QRIS', label: 'QRIS' },
    { method: 'BCA_TRANSFER', label: 'Transfer BCA' },
  ];

  const paidOrders = orders.filter(
    (o) => o.paymentStatus === 'PAID' && o.status !== 'CANCELLED'
  );
  const transactions = paidOrders.map((o, idx) => {
    const method: PaymentMethod = o.paymentMethod ?? 'CASH';
    return {
      no: idx + 1,
      paid_at: now.toISOString(),
      paid_at_label: o.createdAtLabel,
      order_code: o.orderCode,
      customer_name: o.customerName,
      service_label: o.serviceSummary,
      payment_method: method,
      payment_method_label: getPaymentMethodLabel(method),
      amount: o.totalPrice,
      amount_label: formatRupiah(o.totalPrice),
    };
  });

  const cashInTotal = dashboardData.totalCashIn;
  const txCount = dashboardData.transactionCount;

  return {
    report: {
      title: 'Laporan Rekapitulasi Kas',
      business_name: 'JB Laundry',
      period: {
        from: range.from,
        to: range.to,
        timezone: 'Asia/Jakarta',
        days: range.days,
        label: range.periodLabel,
      },
      generated_at: now.toISOString(),
      generated_at_label: formatGeneratedAtWib(now),
    },
    summary: {
      cash_in_total: cashInTotal,
      cash_in_total_label: formatRupiah(cashInTotal),
      transactions: txCount,
    },
    by_method: methodEntries.map(({ method, label }) => {
      const m = dashboardData.methodBreakdown[method];
      return {
        method,
        label,
        amount: m.amount,
        amount_label: formatRupiah(m.amount),
        transactions: m.transactions,
      };
    }),
    operational: {
      orders: dashboardData.totalOrdersCount,
      total_weight_kg: dashboardData.totalWeightKg,
      total_billed: dashboardData.totalBilled,
      total_billed_label: formatRupiah(dashboardData.totalBilled),
      outstanding: dashboardData.unpaidTotal,
      outstanding_label: formatRupiah(dashboardData.unpaidTotal),
    },
    daily: dashboardData.dailyRows.map((row, idx) => ({
      date: `${range.to}-${idx}`,
      label: row.dateLabel,
      cash: row.cash,
      qris: row.qris,
      bca_transfer: row.bcaTransfer,
      total: row.total,
      total_label: formatRupiah(row.total),
      transactions: row.ordersCount,
    })),
    transactions,
    is_empty: txCount === 0,
    empty_message:
      txCount === 0
        ? `Nihil transaksi: tidak ada kas masuk pada periode ${range.periodLabel}.`
        : null,
  };
}

export function CashRecapPage(): JSX.Element {
  const { orders, pushToast } = useApp();

  const [period, setPeriod] = useState<DashboardPeriod>('MONTH');
  const [customStartDate, setCustomStartDate] = useState<string>(() => isoDateOffset(-13));
  const [customEndDate, setCustomEndDate] = useState<string>(() => isoDateOffset(0));
  const [draftStartDate, setDraftStartDate] = useState<string>(() => isoDateOffset(-13));
  const [draftEndDate, setDraftEndDate] = useState<string>(() => isoDateOffset(0));
  const [showCustomPicker, setShowCustomPicker] = useState<boolean>(false);
  const [customDateError, setCustomDateError] = useState<string | null>(null);
  const [methodFilter, setMethodFilter] = useState<'ALL' | PaymentMethod>('ALL');
  const [granularity, setGranularity] = useState<'day' | 'week'>('day');
  const [trendSeriesMode, setTrendSeriesMode] = useState<'BOTH' | 'CASH_IN' | 'BILLED'>('BOTH');
  const [tablePage, setTablePage] = useState<number>(1);
  const [visibleChurnCount, setVisibleChurnCount] = useState<number>(3);

  // Interactive click state untuk detail grafik (mencegah flicker saat hover)
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);
  const [hoveredLoadIdx, setHoveredLoadIdx] = useState<number | null>(null);
  const [hoveredServiceCode, setHoveredServiceCode] = useState<string | null>(null);

  const [data, setData] = useState<DashboardData>(() => createEmptyDashboardData('30 Hari Terakhir'));
  const [isLoadingSummary, setIsLoadingSummary] = useState<boolean>(true);
  const [isLoadingTrend, setIsLoadingTrend] = useState<boolean>(true);
  const [isLoadingServiceDist, setIsLoadingServiceDist] = useState<boolean>(true);
  const [isLoadingLoadProjection, setIsLoadingLoadProjection] = useState<boolean>(true);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [cashReport, setCashReport] = useState<CashReportData | null>(null);
  const [reportSource, setReportSource] = useState<'backend' | 'fallback'>('fallback');
  const [isPreparingPrint, setIsPreparingPrint] = useState<boolean>(false);
  const [pendingPrint, setPendingPrint] = useState<boolean>(false);
  const [lastSyncedLabel, setLastSyncedLabel] = useState<string | null>(null);
  const lastHandledNonceRef = useRef<number>(0);
  const dailyTrendRef = useRef<{ key: string; trend: TrendPayload | null }>({ key: '', trend: null });
  const granularityRef = useRef<'day' | 'week'>(granularity);
  granularityRef.current = granularity;
  const isLoadingDashboard = isLoadingSummary || isLoadingTrend || isLoadingServiceDist;

  // Live Churn Prediction state (GET /api/v1/customers/churn-risk - CS042-123)
  const initialChurnCache = getFreshChurnCache(0);
  const [allChurnRisks, setAllChurnRisks] = useState<ChurnRiskCustomer[]>(
    () => initialChurnCache?.items ?? []
  );
  const [churnMeta, setChurnMeta] = useState<ChurnRiskListMeta | null>(
    () => initialChurnCache?.meta ?? null
  );
  const [churnError, setChurnError] = useState<string | null>(null);
  const [isScoringChurn, setIsScoringChurn] = useState<boolean>(() => !initialChurnCache);
  const [churnRiskFilter, setChurnRiskFilter] = useState<'ALL' | ChurnRiskLevel>('ALL');
  const [churnMinRecency, setChurnMinRecency] = useState<number>(0);
  const [draftingChurnId, setDraftingChurnId] = useState<string | null>(null);
  const churnReqSeqRef = useRef<number>(0);

  const handleSapaChurnCustomer = async (cust: ChurnRiskCustomer): Promise<void> => {
    if (draftingChurnId === cust.id) return;
    setDraftingChurnId(cust.id);
    const fallbackMessage =
      `Halo Kak ${cust.customerName}, apa kabar? Kami dari ${OUTLET_NAME} ingin menyapa Kakak. ` +
      `Jika sedang ada tumpukan cucian, kami siap bantu jemput hari ini. Balas pesan ini ya Kak!`;

    try {
      const result = await openWhatsAppDraft({
        request: {
          context: 'CHURN_WINBACK',
          customer_phone: cust.waNumber || cust.customerPhone,
          customer_name: cust.customerName,
          recency_hari: cust.recencyHari,
        },
        fallbackPhone: cust.waNumber || cust.customerPhone,
        fallbackMessage,
      });

      if (result.popupBlocked) {
        try {
          await navigator.clipboard.writeText(result.draftText);
          pushToast(
            'info',
            'Popup WhatsApp diblokir browser',
            'Draf sapaan pelanggan sudah disalin ke clipboard.'
          );
        } catch {
          pushToast('info', 'Popup WhatsApp diblokir browser', 'Izinkan popup untuk membuka WhatsApp.');
        }
      }
    } finally {
      setDraftingChurnId(null);
    }
  };

  const activeRange = useMemo(() => {
    const today = isoDateOffset(0);
    if (period === 'TODAY') {
      return { from: today, to: today, days: 1, periodLabel: formatIndonesianRange(today, today) };
    }
    if (period === '7D') {
      const from = isoDateOffset(-6);
      return { from, to: today, days: 7, periodLabel: formatIndonesianRange(from, today) };
    }
    if (period === 'CUSTOM') {
      const days = countDaysInclusive(customStartDate, customEndDate);
      return {
        from: customStartDate,
        to: customEndDate,
        days,
        periodLabel: formatIndonesianRange(customStartDate, customEndDate),
      };
    }
    const from = isoDateOffset(-29);
    return {
      from,
      to: today,
      days: 30,
      periodLabel: formatIndonesianRange(from, today),
    };
  }, [period, customStartDate, customEndDate]);

  const unpaidOrders = useMemo(
    () => orders.filter((o) => o.paymentStatus === 'UNPAID' && o.status !== 'CANCELLED'),
    [orders]
  );
  const unpaidCountRef = useRef<number>(unpaidOrders.length);
  unpaidCountRef.current = unpaidOrders.length;

  // Sinkronisasi dasbor ringkas & grafik harian per rentang tanggal (tanpa menunggu AI/laporan PDF)
  useEffect(() => {
    let active = true;
    const rangeKey = `${activeRange.from}|${activeRange.to}`;

    if (reloadNonce > lastHandledNonceRef.current) {
      rangeCoreCache.clear();
      weeklyTrendCache.clear();
      loadProjectionCache = null;
      churnRiskCache.clear();
      lastHandledNonceRef.current = reloadNonce;
    }

    setCashReport(null);
    setReportSource('fallback');
    setDashboardError(null);
    setHoveredTrendIdx(null);
    setHoveredLoadIdx(null);

    const cached = rangeCoreCache.get(rangeKey);
    if (cached && Date.now() - cached.fetchedAt < RECAP_CACHE_TTL_MS) {
      const mappedDailyTrend = mapTrendSeriesFromPayload(cached.dailyTrend);
      const { mappedDist, serviceInsight } = mapServiceDistributionFromPayload(
        cached.dist,
        activeRange.periodLabel
      );
      dailyTrendRef.current = { key: rangeKey, trend: cached.dailyTrend };

      const cashTx = cached.summary.cash_in.transactions;
      const avgPerTx = cashTx > 0 ? Math.round(cached.summary.cash_in.total / cashTx) : 0;

      setIsLoadingSummary(false);
      setIsLoadingTrend(false);
      setIsLoadingServiceDist(false);
      setLastSyncedLabel(cached.syncedLabel);
      setData((prev) => ({
        ...prev,
        periodLabel: activeRange.periodLabel,
        totalCashIn: cached.summary.cash_in.total,
        totalBilled: cached.summary.orders.total_billed,
        totalOrdersCount: cached.summary.orders.count,
        totalWeightKg: cached.summary.orders.total_weight_kg,
        cashInDeltaLabel:
          cashTx > 0
            ? `${cashTx} pembayaran tercatat (basis kas / paid_at)`
            : `Nihil transaksi: tidak ada kas masuk pada periode ${activeRange.periodLabel}.`,
        transactionCount: cashTx,
        avgOrdersPerDay: Math.round(cached.summary.orders.count / Math.max(1, activeRange.days)),
        avgPerOrder: avgPerTx,
        avgPerOrderNote: `${formatWeightId(cached.summary.orders.total_weight_kg)} kg total berat order aktif`,
        unpaidTotal: cached.summary.orders.outstanding,
        unpaidCount: cached.summary.orders.unpaid_count ?? unpaidCountRef.current,
        methodBreakdown: cached.summary.cash_in.by_method,
        ...(granularityRef.current === 'day'
          ? {
              trendSeries: mappedDailyTrend,
              peakDayLabel: getPeakDayLabel(mappedDailyTrend),
            }
          : {}),
        serviceDistribution: mappedDist,
        serviceInsight,
        dailyRows: mapDailyRowsFromTrend(mappedDailyTrend),
        isFromBackend: true,
      }));
      setTablePage(1);
      return () => {
        active = false;
      };
    }

    setIsLoadingSummary(true);
    setIsLoadingTrend(true);
    setIsLoadingServiceDist(true);

    const summaryPromise = fetchDashboardSummary(activeRange.from, activeRange.to).then((summary) => {
      if (!active) return null;
      setIsLoadingSummary(false);

      if (!summary) {
        setData((prev) => {
          const empty = createEmptyDashboardData(activeRange.periodLabel);
          return {
            ...empty,
            loadProjection: prev.loadProjection,
            loadSource: prev.loadSource,
            loadInsightTitle: prev.loadInsightTitle,
            loadInsightDesc: prev.loadInsightDesc,
          };
        });
        setDashboardError(
          'Gagal memuat data dasbor dari server backend. Pastikan server aktif dan sesi login valid.'
        );
        setLastSyncedLabel(null);
        return null;
      }

      const cashTx = summary.cash_in.transactions;
      const avgPerTx = cashTx > 0 ? Math.round(summary.cash_in.total / cashTx) : 0;
      const syncedClock = formatClockWib(new Date());

      setDashboardError(null);
      setLastSyncedLabel(syncedClock);
      setData((prev) => ({
        ...prev,
        periodLabel: activeRange.periodLabel,
        previousPeriodLabel: 'Tagihan Order (Omzet)',
        totalCashIn: summary.cash_in.total,
        totalBilled: summary.orders.total_billed,
        totalOrdersCount: summary.orders.count,
        totalWeightKg: summary.orders.total_weight_kg,
        cashInDeltaLabel:
          cashTx > 0
            ? `${cashTx} pembayaran tercatat (basis kas / paid_at)`
            : `Nihil transaksi: tidak ada kas masuk pada periode ${activeRange.periodLabel}.`,
        transactionCount: cashTx,
        avgOrdersPerDay: Math.round(summary.orders.count / Math.max(1, activeRange.days)),
        avgPerOrder: avgPerTx,
        avgPerOrderNote: `${formatWeightId(summary.orders.total_weight_kg)} kg total berat order aktif`,
        unpaidTotal: summary.orders.outstanding,
        unpaidCount: summary.orders.unpaid_count ?? unpaidCountRef.current,
        methodBreakdown: summary.cash_in.by_method,
        isFromBackend: true,
      }));
      return { summary, syncedClock };
    });

    const dailyTrendPromise = fetchDashboardRevenueTrend(activeRange.from, activeRange.to, 'day').then(
      (dailyTrend) => {
        if (!active) return null;
        setIsLoadingTrend(false);
        dailyTrendRef.current = { key: rangeKey, trend: dailyTrend };

        const mappedDailyTrend = mapTrendSeriesFromPayload(dailyTrend);
        const mappedDailyRows = mapDailyRowsFromTrend(mappedDailyTrend);

        setData((prev) => ({
          ...prev,
          dailyRows: mappedDailyRows,
          ...(granularityRef.current === 'day'
            ? {
                trendSeries: mappedDailyTrend,
                peakDayLabel: getPeakDayLabel(mappedDailyTrend),
              }
            : {}),
        }));
        setTablePage(1);
        return dailyTrend;
      }
    );

    const distPromise = fetchDashboardServiceDistribution(activeRange.from, activeRange.to).then(
      (dist) => {
        if (!active) return null;
        setIsLoadingServiceDist(false);
        const { mappedDist, serviceInsight } = mapServiceDistributionFromPayload(
          dist,
          activeRange.periodLabel
        );
        setData((prev) => ({
          ...prev,
          serviceDistribution: mappedDist,
          serviceInsight,
        }));
        return dist;
      }
    );

    void Promise.all([summaryPromise, dailyTrendPromise, distPromise]).then(
      ([summaryResult, dailyTrend, dist]) => {
        if (!active || !summaryResult) return;
        rangeCoreCache.set(rangeKey, {
          summary: summaryResult.summary,
          dailyTrend,
          dist,
          fetchedAt: Date.now(),
          syncedLabel: summaryResult.syncedClock,
        });
      }
    );

    return () => {
      active = false;
    };
  }, [
    activeRange.from,
    activeRange.to,
    activeRange.days,
    activeRange.periodLabel,
    reloadNonce,
  ]);

  // Perubahan kerapatan grafik (Harian <-> Mingguan) tanpa memuat ulang kartu ringkasan/distribusi/AI
  useEffect(() => {
    const rangeKey = `${activeRange.from}|${activeRange.to}`;
    if (granularity === 'day') {
      const dailyTrend =
        dailyTrendRef.current.key === rangeKey
          ? dailyTrendRef.current.trend
          : rangeCoreCache.get(rangeKey)?.dailyTrend ?? null;
      if (dailyTrend) {
        const mapped = mapTrendSeriesFromPayload(dailyTrend);
        setIsLoadingTrend(false);
        setData((prev) => ({
          ...prev,
          trendSeries: mapped,
          peakDayLabel: getPeakDayLabel(mapped),
        }));
      }
      return;
    }

    const weekCacheKey = `${rangeKey}|week`;
    const cachedWeek = weeklyTrendCache.get(weekCacheKey);
    if (cachedWeek && Date.now() - cachedWeek.fetchedAt < RECAP_CACHE_TTL_MS) {
      const mapped = mapTrendSeriesFromPayload(cachedWeek.trend);
      setIsLoadingTrend(false);
      setData((prev) => ({
        ...prev,
        trendSeries: mapped,
        peakDayLabel: getPeakDayLabel(mapped),
      }));
      return;
    }

    let active = true;
    setIsLoadingTrend(true);
    fetchDashboardRevenueTrend(activeRange.from, activeRange.to, 'week')
      .then((weekTrend) => {
        if (!active) return;
        setIsLoadingTrend(false);
        if (!weekTrend) return;
        weeklyTrendCache.set(weekCacheKey, { trend: weekTrend, fetchedAt: Date.now() });
        const mapped = mapTrendSeriesFromPayload(weekTrend);
        setData((prev) => ({
          ...prev,
          trendSeries: mapped,
          peakDayLabel: getPeakDayLabel(mapped),
        }));
      })
      .catch(() => {
        if (active) setIsLoadingTrend(false);
      });

    return () => {
      active = false;
    };
  }, [granularity, activeRange.from, activeRange.to, reloadNonce]);

  // Proyeksi beban 7 hari (FastAPI AI/DS) berjalan independen agar tidak memblokir kartu & grafik utama
  useEffect(() => {
    if (loadProjectionCache && Date.now() - loadProjectionCache.fetchedAt < RECAP_CACHE_TTL_MS) {
      const mapped = mapLoadProjectionFromPayload(loadProjectionCache.proj);
      setIsLoadingLoadProjection(false);
      setData((prev) => ({
        ...prev,
        loadProjection: mapped.mappedLoad,
        loadSource: mapped.loadSource,
        loadInsightTitle: mapped.loadInsightTitle,
        loadInsightDesc: mapped.loadInsightDesc,
      }));
      return;
    }

    let active = true;
    setIsLoadingLoadProjection(true);
    fetchDashboardLoadProjection()
      .then((proj) => {
        if (!active) return;
        setIsLoadingLoadProjection(false);
        if (proj) {
          loadProjectionCache = { proj, fetchedAt: Date.now() };
        }
        const mapped = mapLoadProjectionFromPayload(proj);
        setData((prev) => ({
          ...prev,
          loadProjection: mapped.mappedLoad,
          loadSource: mapped.loadSource,
          loadInsightTitle: mapped.loadInsightTitle,
          loadInsightDesc: mapped.loadInsightDesc,
        }));
      })
      .catch(() => {
        if (active) setIsLoadingLoadProjection(false);
      });

    return () => {
      active = false;
    };
  }, [reloadNonce]);

  // Ambil daftar prioritas risiko churn pelanggan dari backend (GET /api/v1/customers/churn-risk - CS042-123)
  const loadChurnRisks = useCallback(
    async (showToastOnDone = false, force = false) => {
      if (!force) {
        const cached = getFreshChurnCache(churnMinRecency);
        if (cached) {
          setAllChurnRisks(cached.items);
          setChurnMeta(cached.meta);
          setChurnError(null);
          setIsScoringChurn(false);
          setVisibleChurnCount(3);
          return;
        }
      }

      const reqId = ++churnReqSeqRef.current;
      setIsScoringChurn(true);
      setChurnError(null);

      try {
        // Ambil 20 kandidat teratas sekali per bucket absen, lalu filter tingkat risiko di frontend
        const result = await fetchChurnRiskList({
          limit: 20,
          min_recency_days: churnMinRecency,
        });

        if (reqId !== churnReqSeqRef.current) return;

        const mapped = result.items.map(mapBackendChurnItem);
        churnRiskCache.set(churnMinRecency, {
          items: mapped,
          meta: result.meta,
          fetchedAt: Date.now(),
        });
        setAllChurnRisks(mapped);
        setChurnMeta(result.meta);
        setVisibleChurnCount(3);

        if (showToastOnDone) {
          const isFallback =
            result.meta.is_fallback ||
            result.meta.deadline_exceeded ||
            result.meta.circuit_open;
          pushToast(
            mapped.length === 0 || !isFallback ? 'success' : 'info',
            'Daftar pelanggan diperbarui',
            mapped.length === 0
              ? 'Belum ada pelanggan yang perlu disapa ulang saat ini.'
              : isFallback
              ? 'Sebagian hasil memakai perkiraan standar karena sistem analisis sedang sibuk.'
              : 'Daftar pelanggan berisiko sudah diperbarui dari riwayat transaksi terbaru.'
          );
        }
      } catch (err) {
        if (reqId !== churnReqSeqRef.current) return;

        const message =
          err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
            ? err.message
            : 'Tidak dapat terhubung ke server saat ini. Coba beberapa saat lagi.';

        setAllChurnRisks([]);
        setChurnMeta(null);
        setChurnError(message);

        if (showToastOnDone) {
          pushToast(
            'error',
            'Gagal memperbarui daftar pelanggan',
            'Tidak dapat terhubung ke server saat ini. Coba beberapa saat lagi.'
          );
        }
      } finally {
        if (reqId === churnReqSeqRef.current) {
          setIsScoringChurn(false);
        }
      }
    },
    [churnMinRecency, pushToast]
  );

  const [churnReady, setChurnReady] = useState<boolean>(() => Boolean(initialChurnCache));

  useEffect(() => {
    if (churnReady) return;
    if (!isLoadingSummary) {
      setChurnReady(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setChurnReady(true);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [churnReady, isLoadingSummary]);

  useEffect(() => {
    if (!churnReady) return;
    void loadChurnRisks(false);
  }, [churnReady, loadChurnRisks]);

  useEffect(() => {
    setVisibleChurnCount(3);
  }, [churnRiskFilter, churnMinRecency]);

  const churnRisks = useMemo(() => {
    const filtered =
      churnRiskFilter === 'ALL'
        ? allChurnRisks
        : allChurnRisks.filter((item) => item.riskLevel === churnRiskFilter);
    return filtered;
  }, [allChurnRisks, churnRiskFilter]);

  const visibleChurnRisks = useMemo(
    () => churnRisks.slice(0, visibleChurnCount),
    [churnRisks, visibleChurnCount]
  );
  const remainingChurnCount = Math.max(0, churnRisks.length - visibleChurnCount);

  const filteredTotals = useMemo(() => {
    const cashSum = data.methodBreakdown.CASH.amount;
    const qrisSum = data.methodBreakdown.QRIS.amount;
    const bcaSum = data.methodBreakdown.BCA_TRANSFER.amount;

    if (methodFilter === 'CASH') {
      return {
        total: cashSum,
        tx: data.methodBreakdown.CASH.transactions,
        cashSum,
        qrisSum,
        bcaSum,
      };
    }
    if (methodFilter === 'QRIS') {
      return {
        total: qrisSum,
        tx: data.methodBreakdown.QRIS.transactions,
        cashSum,
        qrisSum,
        bcaSum,
      };
    }
    if (methodFilter === 'BCA_TRANSFER') {
      return {
        total: bcaSum,
        tx: data.methodBreakdown.BCA_TRANSFER.transactions,
        cashSum,
        qrisSum,
        bcaSum,
      };
    }

    return {
      total: data.totalCashIn,
      tx: data.transactionCount,
      cashSum,
      qrisSum,
      bcaSum,
    };
  }, [data, methodFilter]);

  const fallbackPrintReport = useMemo(
    () => buildFallbackCashReport(activeRange, data, orders),
    [activeRange, data, orders]
  );

  const effectivePrintReport = cashReport ?? fallbackPrintReport;

  useEffect(() => {
    if (!pendingPrint) return;
    const periodMeta = effectivePrintReport.report.period;
    const previousTitle = document.title;
    document.title =
      periodMeta.from === periodMeta.to
        ? `Laporan-Kas-JB-Laundry-${periodMeta.from}`
        : `Laporan-Kas-JB-Laundry-${periodMeta.from}_sd_${periodMeta.to}`;

    const restoreTitle = (): void => {
      document.title = previousTitle;
    };
    window.addEventListener('afterprint', restoreTitle);

    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        window.print();
        setPendingPrint(false);
        setIsPreparingPrint(false);
        restoreTitle();
      });
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      window.removeEventListener('afterprint', restoreTitle);
      restoreTitle();
    };
  }, [pendingPrint, effectivePrintReport]);

  const handleApplyCustomDates = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!draftStartDate || !draftEndDate) {
      setCustomDateError('Pilih tanggal mulai dan tanggal selesai.');
      return;
    }
    if (draftStartDate > draftEndDate) {
      setCustomDateError('Tanggal mulai tidak boleh lebih besar dari tanggal selesai.');
      return;
    }
    if (countDaysInclusive(draftStartDate, draftEndDate) > 366) {
      setCustomDateError('Rentang tanggal maksimal 366 hari sesuai aturan laporan.');
      return;
    }
    setCustomDateError(null);
    setCustomStartDate(draftStartDate);
    setCustomEndDate(draftEndDate);
    setPeriod('CUSTOM');
    setShowCustomPicker(false);
    pushToast(
      'info',
      'Rentang tanggal diperbarui',
      formatIndonesianRange(draftStartDate, draftEndDate)
    );
  };

  const handleDownloadReport = async (): Promise<void> => {
    if (isPreparingPrint) return;
    setIsPreparingPrint(true);

    try {
      const freshReport = await fetchCashReport(activeRange.from, activeRange.to);
      setCashReport(freshReport);
      setReportSource('backend');
      setLastSyncedLabel(formatClockWib(new Date()));

      const filename = await downloadCashReportPdf(freshReport);

      if (freshReport.is_empty) {
        pushToast(
          'info',
          'PDF rekap kas nihil diunduh',
          `${filename} berhasil disimpan (tidak ada kas masuk pada periode ini).`
        );
      } else {
        pushToast(
          'success',
          'Laporan PDF A4 berhasil diunduh',
          `${filename} telah disimpan ke perangkat Anda.`
        );
      }
      setIsPreparingPrint(false);
    } catch (err: unknown) {
      const apiErr = err as { statusCode?: number; message?: string };
      if (apiErr?.statusCode === 401) {
        setIsPreparingPrint(false);
        return;
      }
      if (apiErr?.statusCode === 400 || apiErr?.statusCode === 403) {
        pushToast(
          'error',
          apiErr?.statusCode === 403 ? 'Akses ditolak' : 'Rentang tanggal tidak valid',
          apiErr.message || 'Periksa kembali rentang tanggal laporan.'
        );
        setIsPreparingPrint(false);
        return;
      }

      pushToast(
        'error',
        'Gagal memuat laporan kas dari server',
        apiErr?.message || 'Pastikan backend aktif lalu coba lagi.'
      );
      setIsPreparingPrint(false);
    }
  };

  const handlePrintReport = async (): Promise<void> => {
    if (isPreparingPrint) return;
    setIsPreparingPrint(true);

    try {
      const freshReport = await fetchCashReport(activeRange.from, activeRange.to);
      setCashReport(freshReport);
      setReportSource('backend');
      setLastSyncedLabel(formatClockWib(new Date()));
      setPendingPrint(true);
    } catch (err: unknown) {
      const apiErr = err as { statusCode?: number; message?: string };
      if (apiErr?.statusCode !== 401) {
        pushToast(
          'error',
          'Gagal memuat laporan kas dari server',
          apiErr?.message || 'Pastikan backend aktif lalu coba lagi.'
        );
      }
      setIsPreparingPrint(false);
    }
  };

  const chartPoints = useMemo(() => {
    const series =
      !data.isFromBackend && granularity === 'week'
        ? data.trendSeries.filter((_, i) => i % 2 === 0)
        : data.trendSeries;
    const maxVal = Math.max(
      100000,
      ...series.map((p) => Math.max(p.current, p.billed ?? p.previous))
    );
    const w = 640;
    const h = 190;
    const padX = 28;
    const padY = 18;

    const toCoords = (vals: number[]) =>
      vals.map((v, i) => {
        const x =
          vals.length === 1
            ? w / 2
            : padX + (i / Math.max(1, vals.length - 1)) * (w - padX * 2);
        const y = h - padY - (v / maxVal) * (h - padY * 2);
        return { x, y, v };
      });

    return {
      w,
      h,
      maxVal,
      series,
      cashInCoords: toCoords(series.map((s) => s.current)),
      billedCoords: toCoords(series.map((s) => s.billed ?? s.previous)),
    };
  }, [data.trendSeries, data.isFromBackend, granularity]);

  const activeTrendPoint =
    hoveredTrendIdx !== null && chartPoints.series[hoveredTrendIdx]
      ? chartPoints.series[hoveredTrendIdx]
      : null;

  const maxLoadValue = Math.max(...data.loadProjection.map((d) => d.predictedWeightKg), 1);

  const totalDailyPages = Math.max(1, Math.ceil(data.dailyRows.length / DAILY_PAGE_SIZE));
  const safeTablePage = Math.min(tablePage, totalDailyPages);
  const paginatedDailyRows = data.dailyRows.slice(
    (safeTablePage - 1) * DAILY_PAGE_SIZE,
    safeTablePage * DAILY_PAGE_SIZE
  );

  const syncTone = isLoadingDashboard ? 'neutral' : data.isFromBackend ? 'ready' : dashboardError ? 'danger' : 'warning';
  const syncLabel = isLoadingDashboard
    ? 'Memuat data'
    : data.isFromBackend
      ? `Tersinkron ${lastSyncedLabel ?? ''}`.trim()
      : dashboardError
        ? 'Gagal terhubung'
        : 'Menunggu sinkronisasi';

  const methodSplit = [
    { key: 'CASH', label: 'Tunai', amount: filteredTotals.cashSum, tone: 'bg-brand-600' },
    { key: 'QRIS', label: 'QRIS', amount: filteredTotals.qrisSum, tone: 'bg-brand-500/60' },
    { key: 'BCA_TRANSFER', label: 'Transfer BCA', amount: filteredTotals.bcaSum, tone: 'bg-ink-3/50' },
  ] as const;
  const methodTotal = Math.max(1, methodSplit.reduce((sum, m) => sum + m.amount, 0));

  const summaryCardClass =
    'rounded-surface border border-transparent bg-white p-5 shadow-ring transition-[transform,box-shadow] duration-200 ease-out hover:shadow-raised motion-safe:hover:-translate-y-0.5';

  const sectionClass = 'rounded-surface border border-transparent bg-white p-5 shadow-ring sm:p-6';

  const churnTone = (level: ChurnRiskLevel) => (level === 'HIGH' ? 'danger' : level === 'MEDIUM' ? 'warning' : 'done');

  const churnStatus = (() => {
    if (isScoringChurn) return { tone: 'neutral' as const, label: 'Sedang menghubungkan' };
    if (churnError || churnMeta?.is_fallback || churnMeta?.deadline_exceeded || churnMeta?.circuit_open)
      return { tone: 'danger' as const, label: 'Gagal terhubung' };
    if (!churnMeta || churnMeta.evaluated_candidates === 0)
      return { tone: 'neutral' as const, label: 'Belum ada pelanggan' };
    if (churnMeta.fallback_count > 0 && churnMeta.fallback_count < churnMeta.evaluated_candidates)
      return { tone: 'warning' as const, label: 'Sebagian perkiraan standar' };
    return { tone: 'ready' as const, label: 'Terhubung' };
  })();

  const downloadButton = (
    <Button disabled={isPreparingPrint} onClick={() => void handleDownloadReport()}>
      {isPreparingPrint ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <Download aria-hidden="true" />}
      {isPreparingPrint ? 'Menyiapkan…' : 'Unduh Laporan PDF'}
    </Button>
  );

  return (
    <AppShell
      pageTitle="Rekap Kas"
      pageSubtitle="Kas masuk dihitung dari pembayaran yang diterima; tagihan dari order yang tidak dibatalkan."
      headerRight={
        <>
          <StatusDot tone={syncTone} className="text-caption">
            {syncLabel}
          </StatusDot>
          <Button variant="secondary" disabled={isPreparingPrint} onClick={() => void handlePrintReport()}>
            <Printer aria-hidden="true" />
            Cetak
          </Button>
          {downloadButton}
        </>
      }
      mobileHeaderRight={
        <button
          type="button"
          disabled={isPreparingPrint}
          onClick={() => void handleDownloadReport()}
          aria-label="Unduh Laporan PDF"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white disabled:opacity-45 [&_svg]:size-5"
        >
          <Download />
        </button>
      }
    >
      <div className="no-print flex flex-col gap-6">
        {dashboardError && (
          <div role="alert" className="flex flex-col gap-3 rounded-inset bg-danger-soft px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-danger">
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <div>
                <p className="text-ui font-bold">Data rekap belum terhubung ke server</p>
                <p className="mt-0.5 text-ui">{dashboardError}</p>
              </div>
            </div>
            <Button variant="danger" size="sm" disabled={isLoadingDashboard} onClick={() => setReloadNonce((n) => n + 1)}>
              <RefreshCw aria-hidden="true" className={cn(isLoadingDashboard && 'motion-safe:animate-spin')} />
              Coba lagi
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <Segmented
            value={period}
            onChange={(next) => {
              if (next === 'CUSTOM') {
                setDraftStartDate(customStartDate);
                setDraftEndDate(customEndDate);
                setCustomDateError(null);
                setPeriod('CUSTOM');
                setShowCustomPicker((prev) => (period === 'CUSTOM' ? !prev : true));
              } else {
                setPeriod(next);
                setShowCustomPicker(false);
                setCustomDateError(null);
              }
            }}
            options={[
              { value: 'TODAY', label: 'Hari ini' },
              { value: '7D', label: '7 hari' },
              { value: 'MONTH', label: '30 hari' },
              { value: 'CUSTOM', label: 'Kustom' },
            ]}
            ariaLabel="Periode rekap"
            layoutId="rekap-period-indicator"
            size="sm"
          />
          <button
            type="button"
            onClick={() => {
              setDraftStartDate(customStartDate);
              setDraftEndDate(customEndDate);
              setCustomDateError(null);
              setShowCustomPicker((v) => !v);
            }}
            aria-expanded={showCustomPicker}
            className={cn(
              'inline-flex h-10 items-center gap-2 rounded-full border bg-white px-4 text-[13px] font-semibold transition-[border-color,color] duration-150 ease-out [&_svg]:size-4',
              showCustomPicker || period === 'CUSTOM' ? 'border-brand-600 text-brand-700' : 'border-field text-ink-2 hover:border-ink-3'
            )}
          >
            <Calendar aria-hidden="true" />
            {data.periodLabel}
            <ChevronDown aria-hidden="true" className="text-ink-3" />
          </button>
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as 'ALL' | PaymentMethod)}
            aria-label="Filter metode pembayaran"
            className="h-10 rounded-full border border-field bg-white pl-4 pr-8 text-[13px] font-semibold text-ink-2 hover:border-ink-3 focus-visible:border-brand-600"
          >
            <option value="ALL">Semua metode</option>
            <option value="CASH">Tunai</option>
            <option value="QRIS">QRIS</option>
            <option value="BCA_TRANSFER">Transfer BCA</option>
          </select>
        </div>

        {showCustomPicker && (
          <form onSubmit={handleApplyCustomDates} className="flex flex-col gap-4 rounded-surface border border-transparent bg-white p-5 shadow-ring">
            <div className="flex flex-wrap items-end gap-4">
              {[
                { id: 'custom-date-from', label: 'Dari tanggal', value: draftStartDate, set: setDraftStartDate, min: '', max: draftEndDate },
                { id: 'custom-date-to', label: 'Sampai tanggal', value: draftEndDate, set: setDraftEndDate, min: draftStartDate, max: '' },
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
                    onChange={(e) => {
                      setCustomDateError(null);
                      field.set(e.target.value);
                    }}
                    className="h-11 rounded-inset border border-field bg-white px-3 text-base text-ink sm:text-ui"
                  />
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                {[
                  { label: '7 hari', from: isoDateOffset(-6) },
                  { label: '14 hari', from: isoDateOffset(-13) },
                  {
                    label: 'Awal bulan',
                    from: `${getWibTodayIso().slice(0, 8)}01`,
                  },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setCustomDateError(null);
                      setDraftStartDate(preset.from);
                      setDraftEndDate(isoDateOffset(0));
                    }}
                    className="h-11 rounded-full px-3.5 text-[13px] font-semibold text-brand-700 transition-colors duration-150 ease-out hover:bg-brand-100/70"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="flex gap-2 sm:ml-auto">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setShowCustomPicker(false);
                    setCustomDateError(null);
                  }}
                >
                  Tutup
                </Button>
                <Button type="submit">Terapkan</Button>
              </div>
            </div>
            {customDateError && (
              <p role="alert" className="text-ui font-semibold text-danger">
                {customDateError}
              </p>
            )}
          </form>
        )}

        {isLoadingSummary && !data.isFromBackend ? (
          <SkeletonRegion label="Memuat ringkasan kas" className="grid gap-4 xl:grid-cols-4">
            <div className="rounded-surface bg-white p-5 shadow-ring xl:col-span-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-3 h-9 w-56" />
              <Skeleton className="mt-6 h-2 w-full rounded-full" />
            </div>
            {[0, 1].map((i) => (
              <div key={i} className="rounded-surface bg-white p-5 shadow-ring">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="mt-3 h-8 w-36" />
                <Skeleton className="mt-3 h-3 w-24" />
              </div>
            ))}
          </SkeletonRegion>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className={cn(summaryCardClass, 'sm:col-span-2')}>
              <p className="text-ui font-semibold text-ink-2">
                Kas masuk{methodFilter !== 'ALL' ? ` · ${getPaymentMethodLabel(methodFilter)}` : ''}
              </p>
              <p className="mt-1 text-[34px] font-extrabold tabular-nums leading-tight tracking-[-0.015em] text-ink">
                {formatRupiah(filteredTotals.total)}
              </p>
              <p className="mt-0.5 text-ui tabular-nums text-ink-3">{filteredTotals.tx} pembayaran diterima</p>
              <div className="mt-5 flex h-2 w-full overflow-hidden rounded-full bg-ink/[0.06]" aria-hidden="true">
                {methodSplit.map((m) => (
                  <motion.span
                    key={m.key}
                    className={cn('h-full', m.tone)}
                    initial={{ width: 0 }}
                    animate={{ width: `${(m.amount / methodTotal) * 100}%`, transition: { duration: 0.4, ease: 'easeOut' } }}
                  />
                ))}
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-3 text-ui">
                {methodSplit.map((m) => (
                  <div key={m.key} className="min-w-0">
                    <dt className="flex items-center gap-1.5 text-caption text-ink-3">
                      <span aria-hidden="true" className={cn('size-2 rounded-full', m.tone)} />
                      {m.label}
                    </dt>
                    <dd className="mt-0.5 truncate font-bold tabular-nums text-ink">{formatRupiah(m.amount)}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className={summaryCardClass}>
              <p className="text-ui font-semibold text-ink-2">Total tagihan order</p>
              <p className="mt-1 text-[26px] font-extrabold tabular-nums leading-tight text-ink">{formatRupiah(data.totalBilled)}</p>
              <p className="mt-1 text-ui tabular-nums text-ink-3">
                {data.totalOrdersCount} order · {formatWeightId(data.totalWeightKg)} kg
              </p>
              <p className="mt-4 border-t border-ink/[0.08] pt-3 text-caption text-ink-3">
                Rata-rata per transaksi{' '}
                <span className="font-bold tabular-nums text-ink-2">{formatRupiah(data.avgPerOrder)}</span>
              </p>
            </div>

            <Link to="/pesanan?payment=UNPAID" className={cn(summaryCardClass, 'group block')}>
              <p className="text-ui font-semibold text-ink-2">Piutang belum lunas</p>
              <p className="mt-1 text-[26px] font-extrabold tabular-nums leading-tight text-warning">{formatRupiah(data.unpaidTotal)}</p>
              <p className="mt-1 text-ui tabular-nums text-ink-3">{data.unpaidCount} nota belum lunas pada periode ini</p>
              <p className="mt-4 inline-flex items-center gap-1 border-t border-ink/[0.08] pt-3 text-caption font-bold text-brand-700 [&_svg]:size-3.5">
                Lihat nota belum lunas
                <ChevronRight aria-hidden="true" className="transition-transform duration-150 ease-out group-hover:translate-x-0.5" />
              </p>
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section className={sectionClass} aria-labelledby="trend-title">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="trend-title" className="text-section font-bold text-ink">
                  Kas masuk vs tagihan
                </h2>
                <p className="mt-0.5 text-ui text-ink-3">{data.periodLabel} · ketuk titik untuk rincian per hari</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Segmented
                  value={trendSeriesMode}
                  onChange={setTrendSeriesMode}
                  options={[
                    { value: 'BOTH', label: 'Keduanya' },
                    { value: 'CASH_IN', label: 'Kas masuk' },
                    { value: 'BILLED', label: 'Tagihan' },
                  ]}
                  ariaLabel="Garis yang ditampilkan"
                  layoutId="rekap-series-indicator"
                  size="sm"
                />
                <Segmented
                  value={granularity}
                  onChange={setGranularity}
                  options={[
                    { value: 'day', label: 'Harian' },
                    { value: 'week', label: 'Mingguan' },
                  ]}
                  ariaLabel="Kerapatan data"
                  layoutId="rekap-granularity-indicator"
                  size="sm"
                />
              </div>
            </div>

            <div className="mt-4 flex min-h-[52px] flex-wrap items-center justify-between gap-2 rounded-inset bg-canvas px-4 py-2.5 text-ui">
              {activeTrendPoint ? (
                <>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                    <span className="font-bold text-ink">{activeTrendPoint.label}</span>
                    <span className="font-semibold text-brand-700">
                      Kas masuk {formatRupiah(activeTrendPoint.current)} ({activeTrendPoint.transactions} tx)
                    </span>
                    <span className="font-semibold text-ink-2">
                      Tagihan {formatRupiah(activeTrendPoint.billed ?? activeTrendPoint.previous)}
                      {typeof activeTrendPoint.orders === 'number' ? ` (${activeTrendPoint.orders} order)` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-caption tabular-nums text-ink-3">
                    <span>Tunai {formatRupiah(activeTrendPoint.cash)}</span>
                    <span>QRIS {formatRupiah(activeTrendPoint.qris)}</span>
                    <span>BCA {formatRupiah(activeTrendPoint.bcaTransfer)}</span>
                    <button type="button" onClick={() => setHoveredTrendIdx(null)} className="font-bold text-ink-2 hover:text-ink">
                      Tutup
                    </button>
                  </div>
                </>
              ) : (
                <span className="text-ink-3">{data.peakDayLabel || 'Pilih titik pada grafik untuk melihat rincian Tunai, QRIS, dan BCA.'}</span>
              )}
            </div>

            {isLoadingTrend && data.trendSeries.length === 0 && !data.isFromBackend ? (
              <SkeletonRegion label="Memuat grafik kas" className="mt-4">
                <Skeleton className="h-[220px] w-full rounded-inset" />
              </SkeletonRegion>
            ) : chartPoints.series.length === 0 ? (
              <div className="mt-4 flex h-[210px] items-center justify-center rounded-inset border border-dashed border-ink/15 px-4 text-center text-ui text-ink-3">
                Belum ada kas masuk pada periode {data.periodLabel}.
              </div>
            ) : (
              <div className="mt-4 w-full overflow-x-auto overscroll-x-contain">
                <svg
                  viewBox={`0 0 ${chartPoints.w} ${chartPoints.h + 26}`}
                  className="h-[220px] w-full min-w-[480px]"
                  role="img"
                  aria-label={`Grafik kas masuk dan tagihan, ${data.periodLabel}`}
                >
                  {[0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = chartPoints.h - 18 - ratio * (chartPoints.h - 36);
                    return <line key={ratio} x1={28} y1={y} x2={chartPoints.w - 28} y2={y} stroke="rgba(6,21,42,0.08)" />;
                  })}
                  {hoveredTrendIdx !== null && chartPoints.cashInCoords[hoveredTrendIdx] && (
                    <line
                      x1={chartPoints.cashInCoords[hoveredTrendIdx].x}
                      y1={14}
                      x2={chartPoints.cashInCoords[hoveredTrendIdx].x}
                      y2={chartPoints.h - 14}
                      stroke="rgba(6,21,42,0.2)"
                      strokeDasharray="3 3"
                    />
                  )}
                  {(trendSeriesMode === 'BOTH' || trendSeriesMode === 'BILLED') && (
                    <polyline
                      fill="none"
                      stroke="#656E7B"
                      strokeWidth="2"
                      strokeDasharray="5 4"
                      points={chartPoints.billedCoords.map((c) => `${c.x},${c.y}`).join(' ')}
                    />
                  )}
                  {(trendSeriesMode === 'BOTH' || trendSeriesMode === 'CASH_IN') && (
                    <polyline
                      fill="none"
                      stroke="#2364B4"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                      points={chartPoints.cashInCoords.map((c) => `${c.x},${c.y}`).join(' ')}
                    />
                  )}
                  {chartPoints.cashInCoords.map((c, idx) => {
                    const b = chartPoints.billedCoords[idx];
                    const isActive = hoveredTrendIdx === idx;
                    const labelStep = Math.max(1, Math.ceil(chartPoints.series.length / 7));
                    return (
                      <g key={idx} className="cursor-pointer" onClick={() => setHoveredTrendIdx((prev) => (prev === idx ? null : idx))}>
                        <rect x={c.x - 16} y={10} width={32} height={chartPoints.h - 10} fill="transparent" />
                        {(trendSeriesMode === 'BOTH' || trendSeriesMode === 'BILLED') && (
                          <circle cx={b.x} cy={b.y} r={isActive ? 5 : 3} fill="#656E7B" stroke="#FFFFFF" strokeWidth={isActive ? 2 : 0} />
                        )}
                        {(trendSeriesMode === 'BOTH' || trendSeriesMode === 'CASH_IN') && (
                          <circle cx={c.x} cy={c.y} r={isActive ? 5.5 : 3.5} fill="#2364B4" stroke="#FFFFFF" strokeWidth={isActive ? 2 : 0} />
                        )}
                        {(idx % labelStep === 0 || idx === chartPoints.series.length - 1) && (
                          <text
                            x={c.x}
                            y={chartPoints.h + 14}
                            textAnchor="middle"
                            className={cn('text-[10px]', isActive ? 'fill-brand-700 font-bold' : 'fill-ink-3')}
                          >
                            {chartPoints.series[idx].label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-caption text-ink-3">
              <span className="inline-flex items-center gap-2">
                <span aria-hidden="true" className="h-0.5 w-4 rounded-full bg-brand-600" />
                Kas masuk (uang diterima)
              </span>
              <span className="inline-flex items-center gap-2">
                <span aria-hidden="true" className="w-4 border-t-2 border-dashed border-ink-3" />
                Tagihan order (non-batal)
              </span>
            </div>
          </section>

          <section className={sectionClass} aria-labelledby="service-title">
            <h2 id="service-title" className="text-section font-bold text-ink">
              Layanan terlaris
            </h2>
            <p className="mt-0.5 text-ui text-ink-3">Order aktif · {data.periodLabel}</p>
            {isLoadingServiceDist && data.serviceDistribution.length === 0 && !data.isFromBackend ? (
              <SkeletonRegion label="Memuat distribusi layanan" className="mt-5 flex flex-col gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-8 w-full" />
                ))}
              </SkeletonRegion>
            ) : data.serviceDistribution.length === 0 ? (
              <p className="mt-5 rounded-inset bg-canvas p-5 text-center text-ui text-ink-3">Belum ada order aktif pada periode ini.</p>
            ) : (
              <ol className="mt-4 flex flex-col gap-1">
                {data.serviceDistribution.map((item) => {
                  const isSelected = hoveredServiceCode === item.code;
                  return (
                    <li key={item.code}>
                      <button
                        type="button"
                        aria-expanded={isSelected}
                        onClick={() => setHoveredServiceCode((prev) => (prev === item.code ? null : item.code))}
                        className={cn(
                          '-mx-2 w-[calc(100%+16px)] rounded-inset px-2 py-2 text-left transition-colors duration-150 ease-out',
                          isSelected ? 'bg-brand-50' : 'hover:bg-canvas'
                        )}
                      >
                        <span className="flex items-center justify-between gap-3 text-ui">
                          <span className="font-semibold text-ink">{item.name}</span>
                          <span className="tabular-nums text-ink-3">
                            {item.orders} order · <strong className="text-ink">{item.percentage}%</strong>
                          </span>
                        </span>
                        <span className="mt-2 block h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.06]">
                          <motion.span
                            className={cn('block h-full rounded-full', isSelected ? 'bg-brand-800' : 'bg-brand-600')}
                            initial={{ width: 0 }}
                            animate={{
                              width: `${Math.min(100, Math.max(4, item.percentage))}%`,
                              transition: { duration: 0.4, ease: 'easeOut' },
                            }}
                          />
                        </span>
                        {isSelected && (
                          <span className="mt-2 flex justify-between text-caption font-semibold tabular-nums text-brand-800">
                            <span>Berat {formatWeightId(item.weightKg ?? 0)} kg</span>
                            <span>Tagihan {formatRupiah(item.billed ?? 0)}</span>
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
            {data.serviceInsight && <p className="mt-4 text-ui text-ink-2">{data.serviceInsight}</p>}
          </section>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section className={sectionClass} aria-labelledby="load-title">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="load-title" className="text-section font-bold text-ink">
                  Perkiraan beban cucian 7 hari
                </h2>
                <p className="mt-0.5 text-ui text-ink-3">Berat harian (kg) · ketuk batang untuk rincian</p>
              </div>
            </div>

            {hoveredLoadIdx !== null && data.loadProjection[hoveredLoadIdx] && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-inset bg-brand-50 px-4 py-2.5 text-ui tabular-nums text-brand-800">
                <span className="font-bold">
                  {data.loadProjection[hoveredLoadIdx].dayLabel}
                  {data.loadProjection[hoveredLoadIdx].isPeak ? ' · hari puncak' : ''}
                </span>
                <span className="flex flex-wrap items-center gap-3">
                  <span>
                    Berat <strong>{formatWeightId(data.loadProjection[hoveredLoadIdx].predictedWeightKg)} kg</strong>
                  </span>
                  {data.loadProjection[hoveredLoadIdx].predictedRevenueRp && (
                    <span>
                      Est. omzet <strong>{formatRupiah(data.loadProjection[hoveredLoadIdx].predictedRevenueRp!)}</strong>
                    </span>
                  )}
                  <button type="button" onClick={() => setHoveredLoadIdx(null)} className="font-bold hover:text-brand-900">
                    Tutup
                  </button>
                </span>
              </div>
            )}

            {isLoadingLoadProjection && data.loadProjection.length === 0 ? (
              <SkeletonRegion label="Memuat perkiraan beban" className="mt-5">
                <Skeleton className="h-[170px] w-full rounded-inset" />
              </SkeletonRegion>
            ) : data.loadProjection.length === 0 ? (
              <p className="mt-5 flex h-[170px] items-center justify-center rounded-inset border border-dashed border-ink/15 px-4 text-center text-ui text-ink-3">
                Riwayat order belum cukup untuk memproyeksikan 7 hari ke depan.
              </p>
            ) : (
              <div
                className="mt-4 grid h-[180px] items-end gap-2.5 pt-6"
                style={{ gridTemplateColumns: `repeat(${Math.max(1, data.loadProjection.length)}, minmax(0, 1fr))` }}
              >
                {data.loadProjection.map((day, idx) => {
                  const heightPct = Math.round((day.predictedWeightKg / maxLoadValue) * 100);
                  const isActive = hoveredLoadIdx === idx;
                  return (
                    <button
                      key={day.dayLabel}
                      type="button"
                      aria-pressed={isActive}
                      aria-label={`${day.dayLabel}: ${Math.round(day.predictedWeightKg)} kg`}
                      onClick={() => setHoveredLoadIdx((prev) => (prev === idx ? null : idx))}
                      className="flex h-full flex-col items-center justify-end gap-1.5"
                    >
                      <span className={cn('text-caption font-bold tabular-nums', isActive ? 'text-brand-700' : 'text-ink-2')}>
                        {Math.round(day.predictedWeightKg)}
                      </span>
                      <motion.span
                        className={cn(
                          'block w-full origin-bottom rounded-t-[8px] transition-colors duration-150 ease-out',
                          isActive ? 'bg-brand-800' : day.isPeak ? 'bg-brand-600' : 'bg-brand-200 hover:bg-brand-500/50'
                        )}
                        style={{ height: `${Math.max(18, heightPct * 0.7)}%` }}
                        initial={{ scaleY: 0 }}
                        animate={{ scaleY: 1, transition: { duration: 0.4, ease: 'easeOut', delay: idx * 0.03 } }}
                      />
                      <span
                        className={cn(
                          'max-w-full truncate whitespace-nowrap text-caption',
                          day.isPeak || isActive ? 'font-bold text-ink' : 'text-ink-3'
                        )}
                      >
                        {day.dayLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className={sectionClass} aria-labelledby="receivable-title">
            <h2 id="receivable-title" className="text-section font-bold text-ink">
              Piutang perlu ditagih
            </h2>
            {unpaidOrders.length === 0 ? (
              <p className="mt-4 rounded-inset bg-canvas p-5 text-center text-ui text-ink-3">Semua nota aktif sudah lunas.</p>
            ) : (
              <ul className="mt-3 divide-y divide-ink/[0.06]">
                {unpaidOrders.slice(0, 4).map((order) => (
                  <li key={order.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-ui font-semibold text-ink">{order.customerName}</p>
                      <p className="text-caption tabular-nums text-ink-3">
                        #{order.orderCode} ·{' '}
                        {order.status === 'READY_PICKUP' || order.status === 'READY_DELIVERY' ? 'siap diambil' : 'diproses'}
                      </p>
                    </div>
                    <span className="shrink-0 text-ui font-bold tabular-nums text-warning">
                      {formatRupiah(order.amountDue ?? order.totalPrice)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Link
              to="/pesanan?payment=UNPAID"
              className="mt-3 inline-flex items-center gap-1 text-ui font-bold text-brand-700 underline-offset-4 hover:underline [&_svg]:size-4"
            >
              Semua nota belum lunas ({unpaidOrders.length})
              <ChevronRight aria-hidden="true" />
            </Link>
          </section>
        </div>

        <section className={sectionClass} aria-labelledby="churn-title">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="churn-title" className="text-section font-bold text-ink">
                Pelanggan Berisiko Berhenti Langganan
              </h2>
              <p className="mt-0.5 text-ui text-ink-3">
                Pantau pelanggan yang mulai jarang kembali untuk disapa ulang
              </p>
            </div>
            <div className="flex items-center gap-3">
              {churnStatus.tone === 'ready' ? (
                <span
                  role="status"
                  aria-label={churnStatus.label}
                  title={churnStatus.label}
                  className="inline-flex size-2.5 shrink-0 rounded-full bg-success"
                />
              ) : (
                <StatusDot tone={churnStatus.tone} className="text-caption">
                  {churnStatus.label}
                </StatusDot>
              )}
              <Button variant="secondary" size="sm" disabled={isScoringChurn} onClick={() => void loadChurnRisks(true, true)}>
                <RefreshCw aria-hidden="true" className={cn(isScoringChurn && 'motion-safe:animate-spin')} />
                {isScoringChurn ? 'Menghitung…' : 'Hitung ulang'}
              </Button>
            </div>
          </div>

          <div className="mt-4 rounded-inset bg-canvas px-4 py-3 text-caption text-ink-2">
            <p className="mb-2 font-semibold text-ink">Keterangan tingkat risiko pelanggan berhenti langganan:</p>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <li className="flex items-start gap-2">
                <Badge variant="success" className="shrink-0">
                  Rendah
                </Badge>
                <span>Masih rutin mencuci dan kecil kemungkinan berhenti.</span>
              </li>
              <li className="flex items-start gap-2">
                <Badge variant="warning" className="shrink-0">
                  Sedang
                </Badge>
                <span>Mulai jarang datang, sebaiknya mulai disapa agar tetap ingat.</span>
              </li>
              <li className="flex items-start gap-2">
                <Badge variant="danger" className="shrink-0">
                  Tinggi
                </Badge>
                <span>Lama tidak kembali dan berisiko pindah ke laundry lain, prioritaskan untuk dihubungi.</span>
              </li>
            </ul>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <Segmented
              value={churnRiskFilter}
              onChange={setChurnRiskFilter}
              options={[
                { value: 'ALL', label: 'Semua' },
                { value: 'HIGH', label: 'Tinggi' },
                { value: 'MEDIUM', label: 'Sedang' },
                { value: 'LOW', label: 'Rendah' },
              ]}
              ariaLabel="Filter tingkat risiko"
              layoutId="rekap-churn-risk-indicator"
              size="sm"
            />
            <select
              value={churnMinRecency}
              onChange={(e) => setChurnMinRecency(Number(e.target.value))}
              aria-label="Filter lama absen pelanggan"
              className="h-10 rounded-full border border-field bg-white pl-4 pr-8 text-[13px] font-semibold text-ink-2 hover:border-ink-3 focus-visible:border-brand-600"
            >
              <option value={0}>Semua Pelanggan</option>
              <option value={14}>Absen ≥ 14 hari</option>
              <option value={30}>Absen ≥ 30 hari</option>
            </select>
          </div>

          {!churnError && churnMeta && (churnMeta.deadline_exceeded || churnMeta.circuit_open) && (
            <p className="mt-4 flex items-start gap-2 rounded-inset bg-warning-soft px-4 py-3 text-ui text-warning">
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              Sistem analisis sedang sibuk, jadi sebagian hasil sementara memakai perkiraan standar.
            </p>
          )}

          {isScoringChurn && churnRisks.length === 0 ? (
            <SkeletonRegion label="Memeriksa pola kunjungan pelanggan dari riwayat transaksi..." className="mt-4 divide-y divide-ink/[0.06]">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-6 py-4">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-4 flex-1" />
                  <Skeleton className="h-9 w-24 rounded-full" />
                </div>
              ))}
            </SkeletonRegion>
          ) : churnError ? (
            <div role="alert" className="mt-4 flex flex-col gap-3 rounded-inset bg-danger-soft px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5 text-danger">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <div className="text-ui">
                  <p className="font-bold">Gagal memuat daftar pelanggan berisiko</p>
                  <p className="mt-0.5">{churnError}</p>
                </div>
              </div>
              <Button variant="danger" size="sm" disabled={isScoringChurn} onClick={() => void loadChurnRisks(true, true)}>
                Coba lagi
              </Button>
            </div>
          ) : churnRisks.length === 0 ? (
            <div className="mt-4 rounded-inset bg-canvas px-5 py-8 text-center">
              <p className="text-ui font-bold text-ink">
                {churnRiskFilter !== 'ALL' || churnMinRecency > 0 ? 'Tidak ada pelanggan sesuai filter' : 'Belum ada data pantauan pelanggan'}
              </p>
              <p className="mx-auto mt-1 max-w-[52ch] text-ui text-ink-3">
                {churnRiskFilter !== 'ALL' || churnMinRecency > 0
                  ? 'Coba ubah atau reset filter tingkat risiko dan lama absen untuk melihat pelanggan lainnya.'
                  : 'Daftar pelanggan akan muncul otomatis setelah ada riwayat pesanan aktif atau selesai yang tercatat.'}
              </p>
              {churnRiskFilter !== 'ALL' || churnMinRecency > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-4"
                  onClick={() => {
                    setChurnRiskFilter('ALL');
                    setChurnMinRecency(0);
                  }}
                >
                  Reset filter
                </Button>
              ) : (
                <Link to="/kasir" className="mt-4 inline-flex text-ui font-bold text-brand-700 underline-offset-4 hover:underline">
                  Catat pesanan di kasir
                </Link>
              )}
            </div>
          ) : (
            <>
              <ul className="mt-4 divide-y divide-ink/[0.06]">
                {visibleChurnRisks.map((cust) => {
                  const isDrafting = draftingChurnId === cust.id;
                  return (
                    <li key={cust.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <p className="font-bold text-ink">{cust.customerName}</p>
                          <StatusDot tone={churnTone(cust.riskLevel)} className="text-caption">
                            Risiko {cust.riskLevel === 'HIGH' ? 'Tinggi' : cust.riskLevel === 'MEDIUM' ? 'Sedang' : 'Rendah'}
                          </StatusDot>
                          {cust.isFallback && <span className="text-caption text-ink-3">perkiraan standar</span>}
                        </div>
                        <p className="mt-0.5 text-caption tabular-nums text-ink-3">
                          {cust.frequency}× transaksi · terakhir {cust.recencyHari} hari lalu · total {formatRupiah(cust.totalBelanjaRp)}
                        </p>
                        <p className="mt-1.5 max-w-[70ch] text-ui text-ink-2">{cust.recommendedAction}</p>
                      </div>
                      <button
                        type="button"
                        disabled={isDrafting}
                        onClick={() => void handleSapaChurnCustomer(cust)}
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 self-start rounded-full px-3.5 text-[13px] font-semibold text-success transition-colors duration-150 ease-out hover:bg-success-soft disabled:opacity-55 sm:self-center [&_svg]:size-4"
                      >
                        {isDrafting ? (
                          <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
                        ) : (
                          <Send aria-hidden="true" />
                        )}
                        {isDrafting ? 'Menyiapkan…' : 'Sapa via WA'}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-col gap-2.5 border-t border-ink/[0.08] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-ui tabular-nums text-ink-3">
                  {visibleChurnRisks.length} dari {churnRisks.length} pelanggan
                  {churnMeta && churnMeta.total_candidates > churnRisks.length ? ` · ${churnMeta.total_candidates} kandidat` : ''}
                </span>
                {churnRisks.length > 3 &&
                  (remainingChurnCount > 0 ? (
                    <Button variant="ghost" size="sm" onClick={() => setVisibleChurnCount((c) => c + 3)}>
                      Lihat {Math.min(3, remainingChurnCount)} lagi
                      <ChevronDown aria-hidden="true" />
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => setVisibleChurnCount(3)}>
                      Tampilkan lebih sedikit
                      <ChevronUp aria-hidden="true" />
                    </Button>
                  ))}
              </div>
            </>
          )}
        </section>

        <section className="rounded-surface border border-transparent bg-white shadow-ring" aria-labelledby="daily-title">
          <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
            <div>
              <h2 id="daily-title" className="text-section font-bold text-ink">
                Kas masuk harian per metode
              </h2>
              <p className="mt-0.5 text-ui text-ink-3">Pembayaran tercatat; order dibatalkan tidak dihitung</p>
            </div>
            <Link
              to={`/riwayat-pembayaran?from=${activeRange.from}&to=${activeRange.to}${
                methodFilter !== 'ALL' ? `&payment_method=${methodFilter}` : ''
              }`}
              className="inline-flex min-h-10 items-center gap-1 text-ui font-bold text-brand-700 underline-offset-4 hover:underline [&_svg]:size-4"
            >
              Lihat rincian transaksi
              <ChevronRight aria-hidden="true" />
            </Link>
          </div>
          <div className="overflow-x-auto overscroll-x-contain">
            <table className="w-full min-w-[640px] border-collapse text-left text-ui tabular-nums">
              <thead>
                <tr className="text-caption font-semibold text-ink-3">
                  <th
                    scope="col"
                    className="sticky left-0 z-10 whitespace-nowrap bg-white px-5 pb-3 pt-2 font-semibold shadow-[1px_0_0_0_rgba(6,21,42,0.08)] sm:px-6 md:static md:shadow-none"
                  >
                    Tanggal
                  </th>
                  <th scope="col" className="px-3 pb-3 pt-2 text-right font-semibold">
                    Transaksi
                  </th>
                  <th scope="col" className="px-3 pb-3 pt-2 text-right font-semibold">
                    Tunai
                  </th>
                  <th scope="col" className="px-3 pb-3 pt-2 text-right font-semibold">
                    QRIS
                  </th>
                  <th scope="col" className="px-3 pb-3 pt-2 text-right font-semibold">
                    Transfer BCA
                  </th>
                  <th scope="col" className="px-5 pb-3 pt-2 text-right font-semibold sm:px-6">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {paginatedDailyRows.length === 0 ? (
                  <tr className="border-t border-ink/[0.06]">
                    <td colSpan={6} className="px-6 py-8 text-center text-ink-3">
                      {cashReport?.empty_message || `Belum ada kas masuk pada periode ${data.periodLabel}.`}
                    </td>
                  </tr>
                ) : (
                  paginatedDailyRows.map((row) => (
                    <tr key={row.dateLabel} className="border-t border-ink/[0.06]">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 whitespace-nowrap bg-white px-5 py-3 font-semibold text-ink shadow-[1px_0_0_0_rgba(6,21,42,0.08)] sm:px-6 md:static md:shadow-none"
                      >
                        {row.dateLabel}
                      </th>
                      <td className="px-3 py-3 text-right text-ink-2">{row.ordersCount}</td>
                      <td className="px-3 py-3 text-right text-ink-2">{formatRupiah(row.cash)}</td>
                      <td className="px-3 py-3 text-right text-ink-2">{formatRupiah(row.qris)}</td>
                      <td className="px-3 py-3 text-right text-ink-2">{formatRupiah(row.bcaTransfer)}</td>
                      <td className="px-5 py-3 text-right font-bold text-ink sm:px-6">{formatRupiah(row.total)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="border-t border-ink/[0.12] bg-canvas font-bold text-ink">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 whitespace-nowrap bg-canvas px-5 py-3.5 text-left shadow-[1px_0_0_0_rgba(6,21,42,0.08)] sm:px-6 md:static md:shadow-none"
                  >
                    Total {data.periodLabel}
                  </th>
                  <td className="px-3 py-3.5 text-right">{filteredTotals.tx}</td>
                  <td className="px-3 py-3.5 text-right">{formatRupiah(filteredTotals.cashSum)}</td>
                  <td className="px-3 py-3.5 text-right">{formatRupiah(filteredTotals.qrisSum)}</td>
                  <td className="px-3 py-3.5 text-right">{formatRupiah(filteredTotals.bcaSum)}</td>
                  <td className="px-5 py-3.5 text-right sm:px-6">{formatRupiah(filteredTotals.total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-ink/[0.08] px-5 py-3 text-ui text-ink-3 sm:px-6">
            <span className="tabular-nums">
              {paginatedDailyRows.length} dari {data.dailyRows.length} hari
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Halaman sebelumnya"
                disabled={safeTablePage <= 1}
                onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                className="flex size-10 items-center justify-center rounded-full text-ink-2 transition-colors duration-150 ease-out hover:bg-canvas disabled:opacity-35 [&_svg]:size-[18px]"
              >
                <ChevronLeft />
              </button>
              <span className="px-1 font-semibold tabular-nums text-ink-2">
                {safeTablePage} / {totalDailyPages}
              </span>
              <button
                type="button"
                aria-label="Halaman berikutnya"
                disabled={safeTablePage >= totalDailyPages}
                onClick={() => setTablePage((p) => Math.min(totalDailyPages, p + 1))}
                className="flex size-10 items-center justify-center rounded-full text-ink-2 transition-colors duration-150 ease-out hover:bg-canvas disabled:opacity-35 [&_svg]:size-[18px]"
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        </section>
      </div>

      <CashReportPrintTemplate report={effectivePrintReport} source={reportSource} />
    </AppShell>
  );
}

export default CashRecapPage;
