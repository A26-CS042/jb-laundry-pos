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
  FileText,
  Loader2,
  Printer,
  ReceiptText,
  RefreshCw,
  Send,
  TrendingUp,
  UserX,
  Wallet,
} from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { CashReportPrintTemplate } from '../components/pos/CashReportPrintTemplate';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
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
  toWhatsAppLink,
} from '../utils/format';
import {
  fetchCashReport,
  fetchChurnRiskList,
  fetchDashboardLoadProjection,
  fetchDashboardRevenueTrend,
  fetchDashboardServiceDistribution,
  fetchDashboardSummary,
} from '../services/posApi';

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
  const [isLoadingDashboard, setIsLoadingDashboard] = useState<boolean>(true);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [cashReport, setCashReport] = useState<CashReportData | null>(null);
  const [reportSource, setReportSource] = useState<'backend' | 'fallback'>('fallback');
  const [isPreparingPrint, setIsPreparingPrint] = useState<boolean>(false);
  const [pendingPrint, setPendingPrint] = useState<boolean>(false);
  const [lastSyncedLabel, setLastSyncedLabel] = useState<string | null>(null);

  // Live Churn Prediction state (GET /api/v1/customers/churn-risk - CS042-123)
  const [churnRisks, setChurnRisks] = useState<ChurnRiskCustomer[]>([]);
  const [churnMeta, setChurnMeta] = useState<ChurnRiskListMeta | null>(null);
  const [churnError, setChurnError] = useState<string | null>(null);
  const [isScoringChurn, setIsScoringChurn] = useState<boolean>(true);
  const [churnRiskFilter, setChurnRiskFilter] = useState<'ALL' | ChurnRiskLevel>('ALL');
  const [churnMinRecency, setChurnMinRecency] = useState<number>(0);
  const churnReqSeqRef = useRef<number>(0);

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

  // Sinkronisasi dasbor + laporan kas live dari Backend Express Gateway (khusus OWNER)
  useEffect(() => {
    let active = true;
    setIsLoadingDashboard(true);
    setDashboardError(null);
    setHoveredTrendIdx(null);
    setHoveredLoadIdx(null);

    Promise.all([
      fetchDashboardSummary(activeRange.from, activeRange.to),
      fetchDashboardRevenueTrend(activeRange.from, activeRange.to, granularity),
      fetchDashboardServiceDistribution(activeRange.from, activeRange.to),
      fetchDashboardLoadProjection(),
      fetchCashReport(activeRange.from, activeRange.to).catch(() => null),
    ])
      .then(([summary, trend, dist, proj, report]) => {
        if (!active) return;

        if (report) {
          setCashReport(report);
          setReportSource('backend');
        } else {
          setCashReport(null);
          setReportSource('fallback');
        }

        // Petakan proyeksi 7 hari dari forecasts[] FastAPI/Express bila tersedia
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

        // Bila backend tidak terjangkau, tampilkan state kosong + banner error (tanpa angka dummy palsu)
        if (!summary) {
          const empty = createEmptyDashboardData(activeRange.periodLabel);
          setData({
            ...empty,
            loadProjection: mappedLoad,
            loadSource: proj?.source === 'MODEL' ? 'MODEL' : 'BASELINE',
            loadInsightDesc: proj?.warning || empty.loadInsightDesc,
          });
          setDashboardError(
            'Gagal memuat data dasbor dari server backend. Pastikan server aktif dan sesi login valid.'
          );
          setLastSyncedLabel(null);
          return;
        }

        setDashboardError(null);
        setLastSyncedLabel(formatClockWib(new Date()));

        const mappedTrend =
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
          })) ?? [];

        const peakPoint = mappedTrend.reduce<(typeof mappedTrend)[number] | null>(
          (best, point) => (!best || point.current > best.current ? point : best),
          null
        );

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

        const mappedDailyRows = report
          ? [...report.daily]
              .reverse()
              .map((row) => ({
                dateLabel: row.label,
                ordersCount: row.transactions,
                cash: row.cash,
                qris: row.qris,
                bcaTransfer: row.bca_transfer,
                total: row.total,
              }))
          : mappedTrend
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

        const cashTx = summary.cash_in.transactions;
        const avgPerTx = cashTx > 0 ? Math.round(summary.cash_in.total / cashTx) : 0;

        setData({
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
          unpaidCount: unpaidOrders.length,
          methodBreakdown: summary.cash_in.by_method,
          trendSeries: mappedTrend,
          peakDayLabel:
            peakPoint && peakPoint.current > 0
              ? `Puncak Kas Masuk: ${peakPoint.label} · ${formatRupiah(peakPoint.current)}`
              : 'Belum ada kas masuk pada periode ini',
          serviceDistribution: mappedDist,
          serviceInsight:
            mappedDist.length > 0
              ? `${mappedDist[0].name} memimpin dengan ${mappedDist[0].orders} order (${mappedDist[0].percentage}%).`
              : 'Belum ada order aktif pada rentang tanggal yang dipilih.',
          loadProjection: mappedLoad,
          loadSource: proj?.source === 'MODEL' ? 'MODEL' : 'BASELINE',
          loadInsightTitle:
            proj?.source === 'MODEL'
              ? 'Prediksi beban harian dari Model ML aktif'
              : 'Proyeksi memakai baseline riwayat lokal',
          loadInsightDesc:
            proj?.warning ||
            'Prediksi permintaan 7 hari ke depan dari FastAPI AI/DS Service melalui Express Gateway.',
          churnRisks: [],
          dailyRows: mappedDailyRows,
          isFromBackend: true,
        });
        setTablePage(1);
      })
      .finally(() => {
        if (active) setIsLoadingDashboard(false);
      });

    return () => {
      active = false;
    };
  }, [
    activeRange.from,
    activeRange.to,
    activeRange.days,
    activeRange.periodLabel,
    granularity,
    reloadNonce,
  ]);

  // Ambil daftar prioritas risiko churn pelanggan dari backend (GET /api/v1/customers/churn-risk - CS042-123)
  const loadChurnRisks = useCallback(
    async (showToastOnDone = false) => {
      const reqId = ++churnReqSeqRef.current;
      setIsScoringChurn(true);
      setChurnError(null);

      try {
        const result = await fetchChurnRiskList({
          limit: 12,
          min_recency_days: churnMinRecency,
          risk_level: churnRiskFilter === 'ALL' ? undefined : churnRiskFilter,
        });

        if (reqId !== churnReqSeqRef.current) return;

        const mapped = result.items.map(mapBackendChurnItem);
        setChurnRisks(mapped);
        setChurnMeta(result.meta);
        setVisibleChurnCount(3);

        if (showToastOnDone) {
          pushToast(
            mapped.length === 0 || !result.meta.is_fallback ? 'success' : 'info',
            'Prediksi churn diperbarui',
            mapped.length === 0
              ? 'Belum ada profil pelanggan yang memenuhi kriteria saat ini.'
              : result.meta.is_fallback || result.meta.deadline_exceeded || result.meta.circuit_open
              ? 'Sebagian/seluruh prediksi menggunakan fallback aturan lokal backend.'
              : 'Dihitung dari riwayat transaksi melalui GET /api/v1/customers/churn-risk.'
          );
        }
      } catch (err) {
        if (reqId !== churnReqSeqRef.current) return;

        const message =
          err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
            ? err.message
            : 'Gagal memuat daftar risiko churn pelanggan dari server.';

        setChurnRisks([]);
        setChurnMeta(null);
        setChurnError(message);

        if (showToastOnDone) {
          pushToast('error', 'Gagal memuat prediksi churn', message);
        }
      } finally {
        if (reqId === churnReqSeqRef.current) {
          setIsScoringChurn(false);
        }
      }
    },
    [churnRiskFilter, churnMinRecency, pushToast]
  );

  useEffect(() => {
    void loadChurnRisks(false);
  }, [loadChurnRisks]);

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

      if (freshReport.is_empty) {
        pushToast(
          'info',
          'Nihil transaksi pada periode ini',
          freshReport.empty_message || 'Pilih "Save as PDF" untuk menyimpan laporan kas nihil.'
        );
      } else {
        pushToast(
          'success',
          'Laporan PDF A4 siap dicetak',
          'Pilih "Save as PDF" pada dialog cetak browser untuk mengunduh PDF A4.'
        );
      }
      setPendingPrint(true);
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

  return (
    <AppShell
      pageTitle="Rekap Kas & Analitik"
      pageSubtitle="Memisahkan Kas Masuk (basis uang diterima) dan Total Tagihan (omzet order aktif)"
      headerRight={
        <Badge variant={data.isFromBackend ? 'success' : dashboardError ? 'danger' : 'warning'}>
          {isLoadingDashboard
            ? 'Memuat data...'
            : data.isFromBackend
            ? `Tersinkron ${lastSyncedLabel ?? 'Live'}`
            : dashboardError
            ? 'Gagal terhubung'
            : 'Menunggu sinkronisasi'}
        </Badge>
      }
      mobileHeaderRight={
        <Badge variant={data.isFromBackend ? 'success' : dashboardError ? 'danger' : 'warning'}>
          {isLoadingDashboard ? '...' : data.isFromBackend ? 'Live' : 'Error'}
        </Badge>
      }
    >
      <div className="no-print flex flex-col gap-5">
        {dashboardError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-rose-900">Dasbor belum terhubung ke backend</p>
                <p className="text-xs text-rose-700 mt-0.5">{dashboardError}</p>
              </div>
            </div>
            <Button
              variant="danger"
              size="sm"
              disabled={isLoadingDashboard}
              onClick={() => setReloadNonce((n) => n + 1)}
            >
              <RefreshCw className={cn('w-3.5 h-3.5', isLoadingDashboard && 'animate-spin')} />
              <span>Coba Lagi</span>
            </Button>
          </div>
        )}

        {/* Controls Bar */}
        <div className="no-print flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="bg-slate-100 p-1 rounded-lg inline-flex items-center gap-1">
              {(
                [
                  { key: 'TODAY', label: 'Hari Ini' },
                  { key: '7D', label: '7 Hari' },
                  { key: 'MONTH', label: '30 Hari' },
                  { key: 'CUSTOM', label: 'Kustom' },
                ] as const
              ).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    if (p.key === 'CUSTOM') {
                      setDraftStartDate(customStartDate);
                      setDraftEndDate(customEndDate);
                      setCustomDateError(null);
                      setPeriod('CUSTOM');
                      setShowCustomPicker((prev) => (period === 'CUSTOM' ? !prev : true));
                    } else {
                      setPeriod(p.key);
                      setShowCustomPicker(false);
                      setCustomDateError(null);
                    }
                  }}
                  className={cn(
                    'h-8 px-3 rounded-[6px] text-[13px] transition-all',
                    period === p.key
                      ? 'bg-white text-slate-900 font-semibold shadow-sm'
                      : 'text-slate-600 font-medium hover:text-slate-900'
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>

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
                'inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border text-[13px] font-medium transition-colors',
                showCustomPicker || period === 'CUSTOM'
                  ? 'border-brand-600 bg-brand-50/50 text-brand-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              )}
            >
              <Calendar className="w-4 h-4 text-slate-500" />
              <span>{data.periodLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'ALL' | PaymentMethod)}
              aria-label="Filter metode pembayaran"
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-700 focus:outline-none focus:border-brand-600"
            >
              <option value="ALL">Semua metode kas</option>
              <option value="CASH">Tunai</option>
              <option value="QRIS">QRIS</option>
              <option value="BCA_TRANSFER">Transfer BCA</option>
            </select>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              variant="secondary"
              size="md"
              disabled={isPreparingPrint}
              onClick={() => void handleDownloadReport()}
            >
              <Printer className="w-4 h-4 text-slate-600" />
              <span>Cetak A4</span>
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={isPreparingPrint}
              onClick={() => void handleDownloadReport()}
            >
              {isPreparingPrint ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{isPreparingPrint ? 'Menyiapkan PDF...' : 'Unduh Laporan PDF'}</span>
            </Button>
          </div>
        </div>

        {showCustomPicker && (
          <form
            onSubmit={handleApplyCustomDates}
            className="no-print bg-white border border-brand-200 rounded-xl p-4 flex flex-col gap-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-end gap-3 flex-wrap">
              <div className="flex flex-col gap-1">
                <label htmlFor="custom-date-from" className="text-xs font-semibold text-slate-600">
                  Dari tanggal
                </label>
                <input
                  id="custom-date-from"
                  type="date"
                  value={draftStartDate}
                  max={draftEndDate || undefined}
                  onChange={(e) => {
                    setCustomDateError(null);
                    setDraftStartDate(e.target.value);
                  }}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-[13px] text-slate-900 focus:outline-none focus:border-brand-600"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="custom-date-to" className="text-xs font-semibold text-slate-600">
                  Sampai tanggal
                </label>
                <input
                  id="custom-date-to"
                  type="date"
                  value={draftEndDate}
                  min={draftStartDate || undefined}
                  onChange={(e) => {
                    setCustomDateError(null);
                    setDraftEndDate(e.target.value);
                  }}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-[13px] text-slate-900 focus:outline-none focus:border-brand-600"
                />
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setCustomDateError(null);
                    setDraftStartDate(isoDateOffset(-6));
                    setDraftEndDate(isoDateOffset(0));
                  }}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700"
                >
                  7 Hari
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomDateError(null);
                    setDraftStartDate(isoDateOffset(-13));
                    setDraftEndDate(isoDateOffset(0));
                  }}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700"
                >
                  14 Hari
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCustomDateError(null);
                    setDraftStartDate(
                      toLocalIsoDate(new Date(now.getFullYear(), now.getMonth(), 1))
                    );
                    setDraftEndDate(toLocalIsoDate(now));
                  }}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700"
                >
                  Awal Bulan–Hari Ini
                </button>
              </div>

              <div className="flex items-center gap-2 sm:ml-auto">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setShowCustomPicker(false);
                    setCustomDateError(null);
                  }}
                >
                  Tutup
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  Terapkan Tanggal
                </Button>
              </div>
            </div>

            {customDateError && (
              <p className="text-xs font-medium text-rose-600" role="alert">
                {customDateError}
              </p>
            )}
          </form>
        )}

        {/* 4 KPI Cards — Membedakan secara eksplisit Kas Masuk (Cash In) vs Total Tagihan (Omzet Order) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-brand-200 rounded-xl p-5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-semibold text-brand-700">
              <span>Kas Masuk (Cash In)</span>
              <Wallet className="w-4 h-4 text-brand-600" />
            </div>
            <p className="text-[28px] font-bold text-slate-900 leading-tight tabular-nums">
              {formatRupiah(filteredTotals.total)}
            </p>
            <p className="text-xs text-slate-600 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-green-700 shrink-0" />
              <span>
                {methodFilter === 'ALL'
                  ? `${filteredTotals.tx} pembayaran diterima (basis kas)`
                  : `Metode ${getPaymentMethodLabel(methodFilter)} · ${filteredTotals.tx} tx`}
              </span>
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Total Tagihan (Omzet Order)</span>
              <ReceiptText className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-[28px] font-bold text-slate-900 leading-tight tabular-nums">
              {formatRupiah(data.totalBilled)}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {data.totalOrdersCount} order aktif ({formatWeightId(data.totalWeightKg)} kg) · non-batal
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Rata-rata / Transaksi Kas</span>
              <FileText className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-[28px] font-bold text-slate-900 leading-tight tabular-nums">
              {formatRupiah(data.avgPerOrder)}
            </p>
            <p className="text-xs text-slate-500">{data.avgPerOrderNote}</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Sisa Piutang (Belum Lunas)</span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-[28px] font-bold text-slate-900 leading-tight tabular-nums">
              {formatRupiah(data.unpaidTotal)}
            </p>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Badge variant="warning">{unpaidOrders.length} nota aktif</Badge>
              <span>tertagih saat diambil</span>
            </div>
          </div>
        </div>

        {/* Row 2: Grafik Interaktif Kas Masuk vs Tagihan Order + Layanan Terlaris */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-4">
          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Tren Kas Masuk vs Total Tagihan (Omzet Order)
                </h2>
                <p className="text-xs text-slate-500">
                  Arahkan kursor atau ketuk titik grafik untuk melihat rincian angka per periode
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="bg-slate-100 p-1 rounded-lg inline-flex items-center gap-1">
                  {(
                    [
                      { key: 'BOTH', label: 'Keduanya' },
                      { key: 'CASH_IN', label: 'Kas Masuk' },
                      { key: 'BILLED', label: 'Tagihan' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.key}
                      type="button"
                      onClick={() => setTrendSeriesMode(mode.key)}
                      className={cn(
                        'h-7 px-2.5 rounded-[6px] text-xs transition-all',
                        trendSeriesMode === mode.key
                          ? 'bg-white text-slate-900 font-semibold shadow-sm'
                          : 'text-slate-600 font-medium'
                      )}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
                <div className="bg-slate-100 p-1 rounded-lg inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setGranularity('day')}
                    className={cn(
                      'h-7 px-2.5 rounded-[6px] text-xs transition-all',
                      granularity === 'day'
                        ? 'bg-white text-slate-900 font-semibold shadow-sm'
                        : 'text-slate-600 font-medium'
                    )}
                  >
                    Harian
                  </button>
                  <button
                    type="button"
                    onClick={() => setGranularity('week')}
                    className={cn(
                      'h-7 px-2.5 rounded-[6px] text-xs transition-all',
                      granularity === 'week'
                        ? 'bg-white text-slate-900 font-semibold shadow-sm'
                        : 'text-slate-600 font-medium'
                    )}
                  >
                    Mingguan
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Tooltip Banner / Bar */}
            <div className="min-h-[54px] rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              {activeTrendPoint ? (
                <>
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="font-bold text-slate-900">{activeTrendPoint.label}</span>
                    <span className="text-brand-700 font-semibold tabular-nums">
                      Kas Masuk: {formatRupiah(activeTrendPoint.current)} ({activeTrendPoint.transactions} tx)
                    </span>
                    <span className="text-emerald-700 font-semibold tabular-nums">
                      Tagihan Order: {formatRupiah(activeTrendPoint.billed ?? activeTrendPoint.previous)}
                      {typeof activeTrendPoint.orders === 'number' ? ` (${activeTrendPoint.orders} order)` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 text-[11px] text-slate-600 tabular-nums">
                    <span>Tunai {formatRupiah(activeTrendPoint.cash)}</span>
                    <span>·</span>
                    <span>QRIS {formatRupiah(activeTrendPoint.qris)}</span>
                    <span>·</span>
                    <span>BCA {formatRupiah(activeTrendPoint.bcaTransfer)}</span>
                    <button
                      type="button"
                      onClick={() => setHoveredTrendIdx(null)}
                      className="ml-1 font-semibold text-slate-500 hover:text-slate-900"
                    >
                      Tutup
                    </button>
                  </div>
                </>
              ) : (
                <span className="text-slate-500">
                  Klik titik pada grafik di bawah untuk memeriksa detail Kas Masuk (Tunai/QRIS/BCA) dan Total Tagihan Order.
                </span>
              )}
            </div>

            {chartPoints.series.length === 0 ? (
              <div className="h-[210px] rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-xs text-slate-500 px-4 text-center">
                Nihil transaksi: tidak ada kas masuk pada periode {data.periodLabel}.
              </div>
            ) : (
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${chartPoints.w} ${chartPoints.h + 26}`}
                  className="w-full min-w-[480px] h-[220px] select-none"
                >
                  {[0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = chartPoints.h - 18 - ratio * (chartPoints.h - 36);
                    return (
                      <line
                        key={ratio}
                        x1={28}
                        y1={y}
                        x2={chartPoints.w - 28}
                        y2={y}
                        stroke="#E2E8F0"
                        strokeDasharray="3 3"
                      />
                    );
                  })}

                  {/* Crosshair vertikal saat titik dipilih */}
                  {hoveredTrendIdx !== null && chartPoints.cashInCoords[hoveredTrendIdx] && (
                    <line
                      x1={chartPoints.cashInCoords[hoveredTrendIdx].x}
                      y1={14}
                      x2={chartPoints.cashInCoords[hoveredTrendIdx].x}
                      y2={chartPoints.h - 14}
                      stroke="#CBD5E1"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                    />
                  )}

                  {/* Garis Total Tagihan / Omzet Order */}
                  {(trendSeriesMode === 'BOTH' || trendSeriesMode === 'BILLED') && (
                    <polyline
                      fill="none"
                      stroke="#059669"
                      strokeWidth="2"
                      strokeDasharray="5 4"
                      points={chartPoints.billedCoords.map((c) => `${c.x},${c.y}`).join(' ')}
                    />
                  )}

                  {/* Garis Kas Masuk (Cash In) */}
                  {(trendSeriesMode === 'BOTH' || trendSeriesMode === 'CASH_IN') && (
                    <polyline
                      fill="none"
                      stroke="#1D63B8"
                      strokeWidth="2.5"
                      points={chartPoints.cashInCoords.map((c) => `${c.x},${c.y}`).join(' ')}
                    />
                  )}

                  {chartPoints.cashInCoords.map((c, idx) => {
                    const b = chartPoints.billedCoords[idx];
                    const isActive = hoveredTrendIdx === idx;
                    const labelStep = Math.max(1, Math.ceil(chartPoints.series.length / 7));
                    return (
                      <g
                        key={idx}
                        className="cursor-pointer"
                        onClick={() =>
                          setHoveredTrendIdx((prev) => (prev === idx ? null : idx))
                        }
                      >
                        {/* Hit target transparan lebar agar mudah di-hover/klik */}
                        <rect
                          x={c.x - 16}
                          y={10}
                          width={32}
                          height={chartPoints.h - 10}
                          fill="transparent"
                        />

                        {(trendSeriesMode === 'BOTH' || trendSeriesMode === 'BILLED') && (
                          <circle
                            cx={b.x}
                            cy={b.y}
                            r={isActive ? 5 : 3}
                            fill="#059669"
                            stroke="#FFFFFF"
                            strokeWidth={isActive ? 2 : 0}
                          />
                        )}

                        {(trendSeriesMode === 'BOTH' || trendSeriesMode === 'CASH_IN') && (
                          <circle
                            cx={c.x}
                            cy={c.y}
                            r={isActive ? 5.5 : 3.5}
                            fill="#1D63B8"
                            stroke="#FFFFFF"
                            strokeWidth={isActive ? 2 : 0}
                          />
                        )}

                        {(idx % labelStep === 0 || idx === chartPoints.series.length - 1) && (
                          <text
                            x={c.x}
                            y={chartPoints.h + 14}
                            textAnchor="middle"
                            className={cn(
                              'text-[10px]',
                              isActive ? 'fill-brand-700 font-bold' : 'fill-slate-400'
                            )}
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

            <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-slate-500">
              <div className="flex items-center gap-4 flex-wrap">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-0.5 bg-brand-600 inline-block" />
                  <span>Kas Masuk / Cash In (basis bayar)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-0.5 border-t-2 border-dashed border-emerald-600 inline-block" />
                  <span>Total Tagihan / Omzet Order (non-batal)</span>
                </span>
              </div>
              <span className="tabular-nums font-medium text-slate-600">{data.peakDayLabel}</span>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Layanan Terlaris</h2>
              <p className="text-xs text-slate-500">
                Distribusi order aktif (non-batal) · {data.periodLabel} · klik baris untuk detail
              </p>
            </div>

            {data.serviceDistribution.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                Belum ada order aktif pada periode ini.
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {data.serviceDistribution.map((item) => {
                  const isSelected = hoveredServiceCode === item.code;
                  return (
                    <div
                      key={item.code}
                      onClick={() =>
                        setHoveredServiceCode((prev) => (prev === item.code ? null : item.code))
                      }
                      className={cn(
                        'space-y-1.5 rounded-lg p-2 -mx-2 transition-colors cursor-pointer',
                        isSelected ? 'bg-brand-50/70' : 'hover:bg-slate-50'
                      )}
                    >
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="font-semibold text-slate-800">{item.name}</span>
                        <span className="text-slate-600 tabular-nums">
                          {item.orders} order ·{' '}
                          <strong className="text-slate-900">{item.percentage}%</strong>
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all',
                            isSelected ? 'bg-brand-800' : 'bg-brand-600'
                          )}
                          style={{ width: `${Math.min(100, Math.max(4, item.percentage))}%` }}
                        />
                      </div>
                      {isSelected && (
                        <div className="flex items-center justify-between text-[11px] text-brand-800 font-medium tabular-nums pt-0.5">
                          <span>Berat: {formatWeightId(item.weightKg ?? 0)} kg</span>
                          <span>Tagihan: {formatRupiah(item.billed ?? 0)}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-auto rounded-lg bg-slate-100 px-3.5 py-2.5 text-xs text-slate-600 leading-[18px]">
              {data.serviceInsight}
            </div>
          </section>
        </div>

        {/* Row 3: Prediksi Permintaan 7 Hari ke Depan (Interaktif) + Piutang */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-4">
          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Prediksi Permintaan 7 Hari ke Depan
                </h2>
                <p className="text-xs text-slate-500">
                  Target beban cucian harian (kg) · klik batang untuk melihat detail
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center h-7 px-2.5 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700">
                  Berat (kg)
                </span>
              </div>
            </div>

            {/* Interactive Detail saat batang diklik */}
            {hoveredLoadIdx !== null && data.loadProjection[hoveredLoadIdx] && (
              <div className="rounded-lg border border-brand-200 bg-brand-50/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-brand-900 tabular-nums">
                <span className="font-bold">
                  {data.loadProjection[hoveredLoadIdx].dayLabel}
                  {data.loadProjection[hoveredLoadIdx].isPeak ? ' · Hari Puncak' : ''}
                </span>
                <div className="flex items-center gap-3 flex-wrap">
                  <span>
                    Berat: <strong>{formatWeightId(data.loadProjection[hoveredLoadIdx].predictedWeightKg)} kg</strong>
                  </span>
                  {data.loadProjection[hoveredLoadIdx].predictedRevenueRp && (
                    <span>
                      Est. Omzet:{' '}
                      <strong>
                        {formatRupiah(data.loadProjection[hoveredLoadIdx].predictedRevenueRp!)}
                      </strong>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setHoveredLoadIdx(null)}
                    className="font-semibold text-brand-700 hover:text-brand-900"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            )}

            {data.loadProjection.length === 0 ? (
              <div className="h-[170px] rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-xs text-slate-500 px-4 text-center">
                Data riwayat order belum cukup atau layanan prediksi belum tersedia untuk proyeksi 7
                hari ke depan.
              </div>
            ) : (
              <div
                className="grid gap-2.5 items-end h-[170px] pt-6"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(1, data.loadProjection.length)}, minmax(0, 1fr))`,
                }}
              >
                {data.loadProjection.map((day, idx) => {
                  const metricVal = day.predictedWeightKg;
                  const heightPct = Math.round((metricVal / maxLoadValue) * 100);
                  const isActive = hoveredLoadIdx === idx;
                  return (
                    <div
                      key={day.dayLabel}
                      onClick={() =>
                        setHoveredLoadIdx((prev) => (prev === idx ? null : idx))
                      }
                      className="flex flex-col items-center gap-1 h-full justify-end cursor-pointer"
                    >
                      <span
                        className={cn(
                          'text-xs font-bold tabular-nums',
                          isActive ? 'text-brand-700' : 'text-slate-700'
                        )}
                      >
                        {Math.round(day.predictedWeightKg)}kg
                      </span>
                      <div
                        className={cn(
                          'w-full rounded-t-lg transition-all',
                          isActive
                            ? 'bg-brand-800 ring-2 ring-brand-300'
                            : day.isPeak
                            ? 'bg-brand-600'
                            : 'bg-brand-100 hover:bg-brand-200'
                        )}
                        style={{ height: `${Math.max(24, heightPct * 0.65)}%` }}
                      />
                      <span
                        className={cn(
                          'text-[11px] whitespace-nowrap truncate max-w-full',
                          day.isPeak || isActive ? 'font-bold text-slate-900' : 'text-slate-500'
                        )}
                      >
                        {day.dayLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3">
            <h2 className="text-base font-semibold text-slate-900">Piutang perlu ditagih</h2>

            {unpaidOrders.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-500">
                Tidak ada nota aktif yang belum lunas saat ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {unpaidOrders.slice(0, 4).map((order) => (
                  <div key={order.id} className="py-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {order.customerName}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        #{order.orderCode} ·{' '}
                        {order.status === 'READY_PICKUP' || order.status === 'READY_DELIVERY'
                          ? 'Siap diambil'
                          : 'Proses'}
                      </p>
                    </div>
                    <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                      {formatRupiah(order.amountDue ?? order.totalPrice)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <Link
              to="/pesanan?payment=UNPAID"
              className="mt-auto inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline pt-1"
            >
              <ChevronRight className="w-3.5 h-3.5" />
              <span>Lihat semua nota belum lunas ({unpaidOrders.length})</span>
            </Link>
          </section>
        </div>

        {/* Row 4: Pelanggan Berisiko Churn (GET /api/v1/customers/churn-risk — CS042-123) */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <UserX className="w-4 h-4 text-rose-600" />
              <span>Pelanggan Berisiko Berhenti Langganan</span>
            </h2>
            <div className="flex items-center gap-3">
              {(() => {
                let dotClass = 'bg-emerald-500 ring-emerald-500/20';
                let dotLabel = 'Model churn terhubung (Live)';

                if (isScoringChurn && !churnMeta) {
                  dotClass = 'bg-slate-400 animate-pulse ring-slate-400/20';
                  dotLabel = 'Memeriksa koneksi model churn...';
                } else if (churnError) {
                  dotClass = 'bg-rose-500 ring-rose-500/20';
                  dotLabel = 'Model churn tidak terhubung';
                } else if (!churnMeta || churnMeta.evaluated_candidates === 0) {
                  dotClass = 'bg-slate-300 ring-slate-300/25';
                  dotLabel = 'Belum ada data pelanggan untuk dievaluasi';
                } else if (
                  churnMeta.fallback_count > 0 &&
                  churnMeta.fallback_count < churnMeta.evaluated_candidates
                ) {
                  dotClass = 'bg-amber-500 ring-amber-500/20';
                  dotLabel = 'Sebagian prediksi menggunakan fallback lokal';
                } else if (
                  churnMeta.is_fallback ||
                  churnMeta.deadline_exceeded ||
                  churnMeta.circuit_open
                ) {
                  dotClass = 'bg-rose-500 ring-rose-500/20';
                  dotLabel = 'Model churn tidak terhubung (fallback lokal)';
                }

                return (
                  <span
                    role="status"
                    title={dotLabel}
                    aria-label={dotLabel}
                    className={cn('inline-block w-2.5 h-2.5 rounded-full ring-4', dotClass)}
                  />
                );
              })()}
              <Button
                variant="secondary"
                size="sm"
                disabled={isScoringChurn}
                onClick={() => void loadChurnRisks(true)}
              >
                <RefreshCw className={cn('w-3.5 h-3.5', isScoringChurn && 'animate-spin')} />
                <span>{isScoringChurn ? 'Menghitung...' : 'Hitung Ulang'}</span>
              </Button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-600">
            <p className="font-medium text-slate-700 mb-2">
              Keterangan tingkat risiko pelanggan berhenti langganan:
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <li className="flex items-start gap-2">
                <Badge variant="success" className="shrink-0">
                  LOW
                </Badge>
                <span className="leading-[18px]">
                  Masih rutin mencuci dan kecil kemungkinan berhenti.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Badge variant="warning" className="shrink-0">
                  MEDIUM
                </Badge>
                <span className="leading-[18px]">
                  Mulai jarang datang, sebaiknya mulai disapa agar tetap ingat.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Badge variant="danger" className="shrink-0">
                  HIGH
                </Badge>
                <span className="leading-[18px]">
                  Lama tidak kembali dan berisiko pindah ke laundry lain, prioritaskan untuk dihubungi.
                </span>
              </li>
            </ul>
          </div>

          {/* Filter tingkat risiko & lama absen */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-100">
            <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Filter tingkat risiko pelanggan">
              {(
                [
                  { value: 'ALL', label: 'Semua' },
                  { value: 'HIGH', label: 'Tinggi (HIGH)' },
                  { value: 'MEDIUM', label: 'Sedang (MEDIUM)' },
                  { value: 'LOW', label: 'Rendah (LOW)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={churnRiskFilter === opt.value}
                  onClick={() => setChurnRiskFilter(opt.value)}
                  className={cn(
                    'h-7 px-2.5 rounded-lg text-xs font-semibold transition-colors border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1',
                    churnRiskFilter === opt.value
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Filter lama absen pelanggan">
              {(
                [
                  { value: 0, label: 'Semua Pelanggan' },
                  { value: 14, label: 'Absen 14 hari' },
                  { value: 30, label: 'Absen 30 hari' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={churnMinRecency === opt.value}
                  onClick={() => setChurnMinRecency(opt.value)}
                  className={cn(
                    'h-7 px-2.5 rounded-lg text-xs font-semibold transition-colors border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1',
                    churnMinRecency === opt.value
                      ? 'bg-brand-600 text-white border-brand-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {!churnError && churnMeta && (churnMeta.deadline_exceeded || churnMeta.circuit_open) && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Layanan ML sedang padat atau melewati batas waktu evaluasi; sebagian profil menggunakan aturan fallback lokal backend agar ringkasan tetap responsif.
              </span>
            </div>
          )}

          {isScoringChurn && churnRisks.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 py-10 px-4 flex flex-col items-center justify-center gap-2 text-center">
              <Loader2 className="w-5 h-5 animate-spin text-brand-600" />
              <p className="text-xs font-medium text-slate-600">
                Memeriksa pola kunjungan pelanggan dari riwayat transaksi...
              </p>
            </div>
          ) : churnError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <p className="font-semibold text-rose-900">Gagal memuat daftar pelanggan berisiko</p>
                  <p className="text-rose-700 mt-0.5">{churnError}</p>
                </div>
              </div>
              <Button
                variant="danger"
                size="sm"
                disabled={isScoringChurn}
                onClick={() => void loadChurnRisks(true)}
              >
                <RefreshCw className={cn('w-3.5 h-3.5', isScoringChurn && 'animate-spin')} />
                <span>Coba Lagi</span>
              </Button>
            </div>
          ) : churnRisks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 flex flex-col items-center justify-center gap-2.5 text-center">
              <div className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-400">
                <UserX className="w-5 h-5" />
              </div>
              <div className="max-w-md space-y-1">
                <p className="text-sm font-semibold text-slate-800">
                  {churnRiskFilter !== 'ALL' || churnMinRecency > 0
                    ? 'Tidak ada pelanggan sesuai filter'
                    : 'Belum ada data pantauan pelanggan'}
                </p>
                <p className="text-xs text-slate-500 leading-[18px]">
                  {churnRiskFilter !== 'ALL' || churnMinRecency > 0
                    ? 'Coba ubah atau reset filter tingkat risiko dan lama absen untuk melihat pelanggan lainnya.'
                    : 'Daftar pelanggan akan muncul otomatis setelah ada riwayat pesanan aktif atau selesai yang tercatat.'}
                </p>
              </div>
              {churnRiskFilter !== 'ALL' || churnMinRecency > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setChurnRiskFilter('ALL');
                    setChurnMinRecency(0);
                  }}
                >
                  Reset Filter
                </Button>
              ) : (
                <Link
                  to="/kasir"
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-brand-700 hover:bg-brand-50 transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                  <span>Catat Pesanan di Kasir</span>
                </Link>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {visibleChurnRisks.map((cust) => {
                  const waRetentionMsg =
                    `Halo Kak ${cust.customerName}, apa kabar? Kami dari ${OUTLET_NAME} ingin menyapa Kakak. ` +
                    `Jika sedang ada tumpukan cucian, kami siap bantu jemput hari ini. Balas pesan ini ya Kak!`;
                  return (
                    <div
                      key={cust.id}
                      className="rounded-xl border border-slate-200 p-4 flex flex-col gap-2.5 bg-slate-50/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">
                            {cust.customerName}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {cust.frequency}x transaksi · {cust.recencyHari} hari lalu
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <Badge
                            variant={
                              cust.riskLevel === 'HIGH'
                                ? 'danger'
                                : cust.riskLevel === 'MEDIUM'
                                ? 'warning'
                                : 'success'
                            }
                          >
                            {cust.riskLevel}
                          </Badge>
                          {cust.isFallback && (
                            <span className="text-[10px] font-medium text-amber-700">
                              Fallback lokal
                            </span>
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 leading-[18px]">
                        {cust.recommendedAction}
                      </p>

                      <div className="mt-auto pt-1 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700 tabular-nums">
                          Total: {formatRupiah(cust.totalBelanjaRp)}
                        </span>
                        <a
                          href={toWhatsAppLink(cust.waNumber || cust.customerPhone, waRetentionMsg)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-green-600 bg-white text-green-700 hover:bg-green-50 text-xs font-semibold transition-colors"
                        >
                          <Send className="w-3 h-3" />
                          <span>Sapa via WA</span>
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span className="text-xs text-slate-500 tabular-nums">
                  Menampilkan {visibleChurnRisks.length} dari {churnRisks.length} profil pelanggan
                  {churnMeta && churnMeta.total_candidates > churnRisks.length
                    ? ` (total ${churnMeta.total_candidates} kandidat di database)`
                    : ''}
                </span>
                {churnRisks.length > 3 &&
                  (remainingChurnCount > 0 ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setVisibleChurnCount((c) => c + 3)}
                    >
                      <span>Lihat lainnya ({remainingChurnCount})</span>
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setVisibleChurnCount(3)}
                    >
                      <span>Tampilkan lebih sedikit</span>
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    </Button>
                  ))}
              </div>
            </>
          )}
        </section>

        {/* Row 5: Rekap Kas Harian per Metode Pembayaran */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Rekap Kas Masuk Harian per Metode Pembayaran
              </h2>
              <p className="text-xs text-slate-500">
                Hanya mencakup kas masuk tercatat (paid_at · order dibatalkan dikecualikan)
              </p>
            </div>

            <div className="no-print flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={isPreparingPrint}
                onClick={() => void handleDownloadReport()}
              >
                <Printer className="w-3.5 h-3.5 text-slate-600" />
                <span>Cetak A4</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={isPreparingPrint}
                onClick={() => void handleDownloadReport()}
              >
                <Download className="w-3.5 h-3.5 text-slate-600" />
                <span>Unduh PDF</span>
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-5">Tanggal</th>
                  <th className="py-3 px-4 text-right">Transaksi Kas</th>
                  <th className="py-3 px-4 text-right">Tunai</th>
                  <th className="py-3 px-4 text-right">QRIS</th>
                  <th className="py-3 px-4 text-right">Transfer BCA</th>
                  <th className="py-3 px-5 text-right">Total Kas Masuk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {paginatedDailyRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                      {cashReport?.empty_message ||
                        `Nihil transaksi: tidak ada kas masuk pada periode ${data.periodLabel}.`}
                    </td>
                  </tr>
                ) : (
                  paginatedDailyRows.map((row) => (
                    <tr key={row.dateLabel} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-semibold text-slate-900">{row.dateLabel}</td>
                      <td className="py-3 px-4 text-right text-slate-700">{row.ordersCount}</td>
                      <td className="py-3 px-4 text-right text-slate-700">
                        {formatRupiah(row.cash)}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-700">
                        {formatRupiah(row.qris)}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-700">
                        {formatRupiah(row.bcaTransfer)}
                      </td>
                      <td className="py-3 px-5 text-right font-bold text-slate-900">
                        {formatRupiah(row.total)}
                      </td>
                    </tr>
                  ))
                )}

                <tr className="bg-slate-50 font-bold text-slate-900 border-t border-slate-200">
                  <td className="py-3.5 px-5">Total Periode ({data.periodLabel})</td>
                  <td className="py-3.5 px-4 text-right">{filteredTotals.tx}</td>
                  <td className="py-3.5 px-4 text-right">{formatRupiah(filteredTotals.cashSum)}</td>
                  <td className="py-3.5 px-4 text-right">{formatRupiah(filteredTotals.qrisSum)}</td>
                  <td className="py-3.5 px-4 text-right">{formatRupiah(filteredTotals.bcaSum)}</td>
                  <td className="py-3.5 px-5 text-right">{formatRupiah(filteredTotals.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="no-print px-5 py-3.5 border-t border-slate-200 flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className="tabular-nums">
              Menampilkan {paginatedDailyRows.length} dari {data.dailyRows.length} hari (Halaman{' '}
              {safeTablePage} dari {totalDailyPages})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeTablePage <= 1}
                onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                className="w-8 h-8 rounded-lg border border-slate-300 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safeTablePage >= totalDailyPages}
                onClick={() => setTablePage((p) => Math.min(totalDailyPages, p + 1))}
                className="w-8 h-8 rounded-lg border border-slate-300 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Template Print / PDF A4 Terintegrasi /api/v1/reports/cash (CS042-85) */}
      <CashReportPrintTemplate report={effectivePrintReport} source={reportSource} />
    </AppShell>
  );
}

export default CashRecapPage;
