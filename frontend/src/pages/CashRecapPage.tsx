import React, { useEffect, useMemo, useState } from 'react';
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
  Send,
  TrendingUp,
  UserX,
  Wallet,
} from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { CashReportPrintTemplate } from '../components/pos/CashReportPrintTemplate';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import {
  CashReportData,
  DashboardData,
  DashboardPeriod,
  OrderRecord,
  PaymentMethod,
} from '../types/pos';
import { formatRupiah, getPaymentMethodLabel, toWhatsAppLink } from '../utils/format';
import {
  fetchCashReport,
  fetchDashboardLoadProjection,
  fetchDashboardRevenueTrend,
  fetchDashboardServiceDistribution,
  fetchDashboardSummary,
} from '../services/posApi';

const FALLBACK_DASHBOARD: DashboardData = {
  periodLabel: '1–24 Nov 2026',
  previousPeriodLabel: '1–24 Okt',
  totalCashIn: 18465000,
  cashInDeltaLabel: '+8,4% vs 1–24 Okt',
  transactionCount: 412,
  avgOrdersPerDay: 17,
  avgPerOrder: 44800,
  avgPerOrderNote: 'naik dari Rp43.100 bulan lalu',
  unpaidTotal: 1235000,
  unpaidCount: 17,
  methodBreakdown: {
    CASH: { amount: 9840000, transactions: 226 },
    QRIS: { amount: 5910000, transactions: 128 },
    BCA_TRANSFER: { amount: 2715000, transactions: 58 },
  },
  trendSeries: [
    { label: '1 Nov', current: 910000, previous: 860000, cash: 490000, qris: 290000, bcaTransfer: 130000, transactions: 18 },
    { label: '3 Nov', current: 610000, previous: 580000, cash: 320000, qris: 200000, bcaTransfer: 90000, transactions: 14 },
    { label: '5 Nov', current: 660000, previous: 610000, cash: 350000, qris: 210000, bcaTransfer: 100000, transactions: 15 },
    { label: '7 Nov', current: 760000, previous: 710000, cash: 410000, qris: 240000, bcaTransfer: 110000, transactions: 16 },
    { label: '9 Nov', current: 730000, previous: 640000, cash: 380000, qris: 230000, bcaTransfer: 120000, transactions: 15 },
    { label: '11 Nov', current: 960000, previous: 890000, cash: 510000, qris: 310000, bcaTransfer: 140000, transactions: 20 },
    { label: '13 Nov', current: 980000, previous: 930000, cash: 520000, qris: 310000, bcaTransfer: 150000, transactions: 21 },
    { label: '15 Nov', current: 640000, previous: 600000, cash: 340000, qris: 200000, bcaTransfer: 100000, transactions: 14 },
    { label: '17 Nov', current: 740000, previous: 690000, cash: 390000, qris: 230000, bcaTransfer: 120000, transactions: 16 },
    { label: '19 Nov', current: 790000, previous: 720000, cash: 420000, qris: 250000, bcaTransfer: 120000, transactions: 17 },
    { label: '21 Nov', current: 1285000, previous: 960000, cash: 655000, qris: 420000, bcaTransfer: 210000, transactions: 25 },
    { label: '23 Nov', current: 925000, previous: 710000, cash: 520000, qris: 310000, bcaTransfer: 95000, transactions: 19 },
    { label: '24 Nov', current: 745000, previous: 590000, cash: 410000, qris: 215000, bcaTransfer: 120000, transactions: 14 },
  ],
  peakDayLabel: 'Puncak: Sab, 21 Nov · Rp1.285.000',
  serviceDistribution: [
    { code: 'REGULER', name: 'Reguler (3 hari)', orders: 190, percentage: 46 },
    { code: 'EXPRESS', name: 'Express (24 jam)', orders: 99, percentage: 24 },
    { code: 'SATUAN', name: 'Satuan', orders: 86, percentage: 21 },
    { code: 'KILAT', name: 'Kilat (12 jam)', orders: 37, percentage: 9 },
  ],
  serviceInsight: 'Reguler masih jadi andalan. Express naik 5 poin dibanding bulan lalu.',
  loadProjection: [
    { dayLabel: 'Rab 25', predictedOrders: 18, predictedWeightKg: 112.5, isPeak: false },
    { dayLabel: 'Kam 26', predictedOrders: 17, predictedWeightKg: 105.0, isPeak: false },
    { dayLabel: 'Jum 27', predictedOrders: 24, predictedWeightKg: 151.2, isPeak: true },
    { dayLabel: 'Sab 28', predictedOrders: 27, predictedWeightKg: 172.8, isPeak: true },
    { dayLabel: 'Min 29', predictedOrders: 21, predictedWeightKg: 132.0, isPeak: false },
    { dayLabel: 'Sen 30', predictedOrders: 15, predictedWeightKg: 94.5, isPeak: false },
    { dayLabel: 'Sel 1 Des', predictedOrders: 17, predictedWeightKg: 107.0, isPeak: false },
  ],
  loadSource: 'MODEL',
  loadInsightTitle: 'Perkiraan ramai pada Jumat–Sabtu (+22%)',
  loadInsightDesc:
    'Sekitar 51 nota (324 kg) dalam dua hari itu. Siapkan 1 staf tambahan di shift siang dan cek stok deterjen sebelum Kamis sore.',
  churnRisks: [
    {
      id: 'churn-1',
      customerName: 'Ibu Ratna Dewi',
      customerPhone: '081288881001',
      frequency: 8,
      recencyHari: 38,
      totalBelanjaRp: 420000,
      churnProbability: 0.84,
      riskLevel: 'HIGH',
      recommendedAction: 'Kirim promo diskon Rp5.000 atau gratis antar-jemput.',
    },
    {
      id: 'churn-2',
      customerName: 'Fajar Nugroho',
      customerPhone: '081388881002',
      frequency: 5,
      recencyHari: 29,
      totalBelanjaRp: 275000,
      churnProbability: 0.71,
      riskLevel: 'HIGH',
      recommendedAction: 'Tanyakan kepuasan cucian terakhir & tawarkan paket Express.',
    },
    {
      id: 'churn-3',
      customerName: 'Siti Aminah',
      customerPhone: '081588881003',
      frequency: 4,
      recencyHari: 21,
      totalBelanjaRp: 196000,
      churnProbability: 0.56,
      riskLevel: 'MEDIUM',
      recommendedAction: 'Ingatkan jadwal antar-jemput rutin akhir pekan via WhatsApp.',
    },
    {
      id: 'churn-4',
      customerName: 'Bambang Hartono',
      customerPhone: '081288881004',
      frequency: 6,
      recencyHari: 25,
      totalBelanjaRp: 312000,
      churnProbability: 0.52,
      riskLevel: 'MEDIUM',
      recommendedAction: 'Tawarkan paket Cuci + Setrika Reguler gratis jemput Pos Wisma Sani.',
    },
    {
      id: 'churn-5',
      customerName: 'Nadia Kusuma',
      customerPhone: '081388881005',
      frequency: 3,
      recencyHari: 19,
      totalBelanjaRp: 158000,
      churnProbability: 0.48,
      riskLevel: 'MEDIUM',
      recommendedAction: 'Kirim pengingat promo Dry Clean kemeja & bed cover bulan ini.',
    },
    {
      id: 'churn-6',
      customerName: 'Dedi Kurniawan',
      customerPhone: '081788881006',
      frequency: 7,
      recencyHari: 16,
      totalBelanjaRp: 345000,
      churnProbability: 0.34,
      riskLevel: 'LOW',
      recommendedAction: 'Pertahankan layanan kilat & kirim link form pick-up praktis.',
    },
  ],
  dailyRows: [
    { dateLabel: 'Sel, 24 Nov', ordersCount: 14, cash: 410000, qris: 215000, bcaTransfer: 120000, total: 745000 },
    { dateLabel: 'Sen, 23 Nov', ordersCount: 19, cash: 520000, qris: 310000, bcaTransfer: 95000, total: 925000 },
    { dateLabel: 'Min, 22 Nov', ordersCount: 23, cash: 610000, qris: 395000, bcaTransfer: 180000, total: 1185000 },
    { dateLabel: 'Sab, 21 Nov', ordersCount: 25, cash: 655000, qris: 420000, bcaTransfer: 210000, total: 1285000 },
    { dateLabel: 'Jum, 20 Nov', ordersCount: 21, cash: 540000, qris: 330000, bcaTransfer: 150000, total: 1020000 },
    { dateLabel: 'Kam, 19 Nov', ordersCount: 16, cash: 430000, qris: 250000, bcaTransfer: 85000, total: 765000 },
    { dateLabel: 'Rab, 18 Nov', ordersCount: 15, cash: 395000, qris: 240000, bcaTransfer: 110000, total: 745000 },
  ],
  isFromBackend: false,
};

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

function formatIndonesianRange(fromIso: string, toIso: string): string {
  const a = parseIsoParts(fromIso);
  const b = parseIsoParts(toIso);
  const monA = ID_SHORT_MONTHS[a.month - 1] ?? 'Jan';
  const monB = ID_SHORT_MONTHS[b.month - 1] ?? 'Jan';

  if (fromIso === toIso) {
    return `${a.day} ${monA} ${a.year}`;
  }
  if (a.year === b.year && a.month === b.month) {
    return `${a.day}–${b.day} ${monA} ${a.year}`;
  }
  if (a.year === b.year) {
    return `${a.day} ${monA}–${b.day} ${monB} ${b.year}`;
  }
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

  const paidOrders = orders.filter((o) => o.paymentStatus === 'PAID');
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
      orders: txCount,
      total_weight_kg: paidOrders.reduce((sum, o) => sum + (o.weightKg || 0), 0),
      total_billed: cashInTotal + dashboardData.unpaidTotal,
      total_billed_label: formatRupiah(cashInTotal + dashboardData.unpaidTotal),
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

const DAILY_PAGE_SIZE = 7;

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
  const [loadMetric, setLoadMetric] = useState<'ORDERS' | 'WEIGHT'>('WEIGHT');
  const [tablePage, setTablePage] = useState<number>(1);
  const [visibleChurnCount, setVisibleChurnCount] = useState<number>(3);
  const [data, setData] = useState<DashboardData>(FALLBACK_DASHBOARD);
  const [cashReport, setCashReport] = useState<CashReportData | null>(null);
  const [reportSource, setReportSource] = useState<'backend' | 'fallback'>('fallback');
  const [isPreparingPrint, setIsPreparingPrint] = useState<boolean>(false);
  const [pendingPrint, setPendingPrint] = useState<boolean>(false);
  const [lastSyncedLabel, setLastSyncedLabel] = useState<string | null>(null);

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

  const visibleChurnRisks = useMemo(
    () => data.churnRisks.slice(0, visibleChurnCount),
    [data.churnRisks, visibleChurnCount]
  );
  const remainingChurnCount = Math.max(0, data.churnRisks.length - visibleChurnCount);

  const unpaidOrders = useMemo(
    () => orders.filter((o) => o.paymentStatus === 'UNPAID'),
    [orders]
  );

  useEffect(() => {
    setTablePage(1);
  }, [activeRange.from, activeRange.to]);

  useEffect(() => {
    let active = true;

    Promise.all([
      fetchDashboardSummary(activeRange.from, activeRange.to),
      fetchDashboardRevenueTrend(activeRange.from, activeRange.to, granularity),
      fetchDashboardServiceDistribution(activeRange.from, activeRange.to),
      fetchDashboardLoadProjection(),
      fetchCashReport(activeRange.from, activeRange.to).catch(() => null),
    ]).then(([summary, trend, dist, proj, report]) => {
      if (!active) return;

      const updatedLoad = [...FALLBACK_DASHBOARD.loadProjection];
      if (proj && proj.predicted_orders !== null && proj.predicted_weight_kg !== null) {
        updatedLoad[0] = {
          ...updatedLoad[0],
          predictedOrders: Math.round(proj.predicted_orders),
          predictedWeightKg: Number(proj.predicted_weight_kg.toFixed(1)),
        };
      }

      if (report !== null) {
        setCashReport(report);
        setReportSource('backend');
      } else {
        setCashReport(null);
        setReportSource('fallback');
      }

      if (summary === null && report === null) {
        setLastSyncedLabel(null);
        setData({
          ...FALLBACK_DASHBOARD,
          periodLabel: activeRange.periodLabel,
          loadProjection: updatedLoad,
          loadSource: proj?.source === 'MODEL' ? 'MODEL' : 'BASELINE',
          loadInsightDesc: proj?.warning || FALLBACK_DASHBOARD.loadInsightDesc,
          isFromBackend: false,
        });
        return;
      }

      const methodBreakdown: DashboardData['methodBreakdown'] = summary?.cash_in.by_method ?? {
        CASH: {
          amount: report?.by_method.find((m) => m.method === 'CASH')?.amount ?? 0,
          transactions: report?.by_method.find((m) => m.method === 'CASH')?.transactions ?? 0,
        },
        QRIS: {
          amount: report?.by_method.find((m) => m.method === 'QRIS')?.amount ?? 0,
          transactions: report?.by_method.find((m) => m.method === 'QRIS')?.transactions ?? 0,
        },
        BCA_TRANSFER: {
          amount: report?.by_method.find((m) => m.method === 'BCA_TRANSFER')?.amount ?? 0,
          transactions: report?.by_method.find((m) => m.method === 'BCA_TRANSFER')?.transactions ?? 0,
        },
      };

      const totalCashIn = summary?.cash_in.total ?? report?.summary.cash_in_total ?? 0;
      const transactionCount = summary?.cash_in.transactions ?? report?.summary.transactions ?? 0;
      const ordersCount = summary?.orders.count ?? report?.operational.orders ?? 0;
      const totalWeightKg = summary?.orders.total_weight_kg ?? report?.operational.total_weight_kg ?? 0;
      const unpaidTotal = summary?.orders.outstanding ?? report?.operational.outstanding ?? 0;
      const resolvedPeriodLabel = report?.report.period.label || activeRange.periodLabel;

      const mappedTrend =
        trend?.series.map((s) => ({
          label: s.period_start.slice(5),
          current: s.cash_in_total,
          previous: Math.round(s.cash_in_total * 0.85),
          cash: s.cash,
          qris: s.qris,
          bcaTransfer: s.bca_transfer,
          transactions: s.transactions,
        })) ?? [];

      const peakPoint =
        mappedTrend.length > 0
          ? mappedTrend.reduce((best, cur) => (cur.current > best.current ? cur : best), mappedTrend[0])
          : null;
      const peakDayLabel =
        peakPoint && peakPoint.current > 0
          ? `Puncak: ${peakPoint.label} · ${formatRupiah(peakPoint.current)}`
          : 'Belum ada transaksi pada periode ini';

      const totalDistOrders =
        dist?.by_laundry_type.reduce((acc, row) => acc + row.orders, 0) || 1;
      const mappedDist =
        dist?.by_laundry_type.map((row) => ({
          code: row.code,
          name: row.name,
          orders: row.orders,
          percentage: Math.round((row.orders / totalDistOrders) * 100),
        })) ?? [];

      const mappedDailyRows = report
        ? [...report.daily].reverse().map((row) => ({
            dateLabel: row.label,
            ordersCount: row.transactions,
            cash: row.cash,
            qris: row.qris,
            bcaTransfer: row.bca_transfer,
            total: row.total,
          }))
        : [...(trend?.series ?? [])].reverse().map((s) => ({
            dateLabel: s.period_start,
            ordersCount: s.transactions,
            cash: s.cash,
            qris: s.qris,
            bcaTransfer: s.bca_transfer,
            total: s.cash_in_total,
          }));

      setLastSyncedLabel(formatClockWib(new Date()));
      setData({
        ...FALLBACK_DASHBOARD,
        periodLabel: resolvedPeriodLabel,
        previousPeriodLabel: '-',
        totalCashIn,
        cashInDeltaLabel: report
          ? `Periode ${report.report.period.days} hari`
          : `Periode ${activeRange.days} hari`,
        transactionCount,
        avgOrdersPerDay: Math.round(ordersCount / Math.max(1, activeRange.days)),
        avgPerOrder: transactionCount > 0 ? Math.round(totalCashIn / transactionCount) : 0,
        avgPerOrderNote: `${ordersCount} order aktif · ${totalWeightKg} kg`,
        unpaidTotal,
        unpaidCount: unpaidOrders.length,
        methodBreakdown,
        trendSeries: mappedTrend,
        peakDayLabel,
        serviceDistribution: mappedDist,
        serviceInsight:
          mappedDist.length > 0
            ? `Layanan terbanyak: ${mappedDist[0].name} (${mappedDist[0].orders} nota · ${mappedDist[0].percentage}%).`
            : 'Belum ada data layanan pada periode ini.',
        dailyRows: mappedDailyRows,
        loadProjection: updatedLoad,
        loadSource: proj?.source === 'MODEL' ? 'MODEL' : 'BASELINE',
        loadInsightDesc: proj?.warning || FALLBACK_DASHBOARD.loadInsightDesc,
        isFromBackend: true,
      });
    });

    return () => {
      active = false;
    };
  }, [activeRange.from, activeRange.to, activeRange.days, activeRange.periodLabel, granularity]);

  const filteredTotals = useMemo(() => {
    if (data.isFromBackend) {
      const cashSum = data.methodBreakdown.CASH.amount;
      const qrisSum = data.methodBreakdown.QRIS.amount;
      const bcaSum = data.methodBreakdown.BCA_TRANSFER.amount;

      if (methodFilter === 'ALL') {
        return {
          total: data.totalCashIn,
          tx: data.transactionCount,
          cashSum,
          qrisSum,
          bcaSum,
        };
      }

      const selected = data.methodBreakdown[methodFilter];
      return {
        total: selected.amount,
        tx: selected.transactions,
        cashSum,
        qrisSum,
        bcaSum,
      };
    }

    const scale =
      period === 'TODAY'
        ? 0.045
        : period === '7D'
        ? 0.36
        : period === 'CUSTOM'
        ? Math.min(2.5, Math.max(1 / 24, activeRange.days / 24))
        : 1;
    const cashSum = Math.round(data.methodBreakdown.CASH.amount * scale);
    const qrisSum = Math.round(data.methodBreakdown.QRIS.amount * scale);
    const bcaSum = Math.round(data.methodBreakdown.BCA_TRANSFER.amount * scale);

    if (methodFilter === 'CASH') {
      return {
        total: cashSum,
        tx: Math.max(1, Math.round(data.methodBreakdown.CASH.transactions * scale)),
        cashSum,
        qrisSum,
        bcaSum,
      };
    }
    if (methodFilter === 'QRIS') {
      return {
        total: qrisSum,
        tx: Math.max(1, Math.round(data.methodBreakdown.QRIS.transactions * scale)),
        cashSum,
        qrisSum,
        bcaSum,
      };
    }
    if (methodFilter === 'BCA_TRANSFER') {
      return {
        total: bcaSum,
        tx: Math.max(1, Math.round(data.methodBreakdown.BCA_TRANSFER.transactions * scale)),
        cashSum,
        qrisSum,
        bcaSum,
      };
    }

    return {
      total: Math.round(data.totalCashIn * scale),
      tx: Math.max(1, Math.round(data.transactionCount * scale)),
      cashSum,
      qrisSum,
      bcaSum,
    };
  }, [data, period, activeRange.days, methodFilter]);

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
      if (apiErr?.statusCode === 400) {
        pushToast(
          'error',
          'Rentang tanggal tidak valid',
          apiErr.message || 'Periksa kembali rentang tanggal laporan.'
        );
        setIsPreparingPrint(false);
        return;
      }

      setCashReport(fallbackPrintReport);
      setReportSource('fallback');
      pushToast(
        'info',
        'Mode pratinjau offline',
        'Server backend tidak terjangkau. Laporan dicetak memakai data lokal yang tersedia.'
      );
      setPendingPrint(true);
    }
  };

  const chartPoints = useMemo(() => {
    const series =
      !data.isFromBackend && granularity === 'week'
        ? data.trendSeries.filter((_, i) => i % 2 === 0)
        : data.trendSeries;
    const maxVal = Math.max(1500000, ...series.map((p) => Math.max(p.current, p.previous)));
    const w = 620;
    const h = 180;
    const padX = 24;
    const padY = 16;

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
      series,
      currentCoords: toCoords(series.map((s) => s.current)),
      prevCoords: toCoords(series.map((s) => s.previous)),
    };
  }, [data.isFromBackend, data.trendSeries, granularity]);

  const totalDailyPages = Math.max(1, Math.ceil(data.dailyRows.length / DAILY_PAGE_SIZE));
  const safeTablePage = Math.min(tablePage, totalDailyPages);
  const dailyStartIndex = (safeTablePage - 1) * DAILY_PAGE_SIZE;
  const paginatedDailyRows = data.dailyRows.slice(
    dailyStartIndex,
    dailyStartIndex + DAILY_PAGE_SIZE
  );
  const dailyPageNumbers = useMemo(() => {
    const maxButtons = 5;
    const startPage = Math.max(
      1,
      Math.min(safeTablePage - Math.floor(maxButtons / 2), totalDailyPages - maxButtons + 1)
    );
    const endPage = Math.min(totalDailyPages, startPage + maxButtons - 1);
    const pages: number[] = [];
    for (let i = startPage; i <= endPage; i += 1) {
      pages.push(i);
    }
    return pages;
  }, [safeTablePage, totalDailyPages]);

  const maxLoadValue = Math.max(
    ...data.loadProjection.map((d) =>
      loadMetric === 'WEIGHT' ? d.predictedWeightKg : d.predictedOrders
    ),
    1
  );

  return (
    <AppShell
      pageTitle="Rekap Kas & Analitik"
      pageSubtitle="Uang masuk tercatat otomatis dari setiap nota lunas"
      headerRight={
        data.isFromBackend ? (
          <Badge variant="success">Tersinkron · {lastSyncedLabel ?? 'Live'}</Badge>
        ) : (
          <Badge variant="warning">Mode Pratinjau Offline</Badge>
        )
      }
      mobileHeaderRight={
        data.isFromBackend ? (
          <Badge variant="success">Live</Badge>
        ) : (
          <Badge variant="warning">Offline</Badge>
        )
      }
    >
      <div className="no-print flex flex-col gap-5">
        {/* Controls Bar */}
        <div className="no-print flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="bg-slate-100 p-1 rounded-lg inline-flex items-center gap-1">
              {(
                [
                  { key: 'TODAY', label: 'Hari Ini' },
                  { key: '7D', label: '7 Hari' },
                  { key: 'MONTH', label: 'Bulan Ini' },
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
              <option value="ALL">Semua metode</option>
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
              {isPreparingPrint ? (
                <Loader2 className="w-4 h-4 text-slate-600 animate-spin" />
              ) : (
                <Printer className="w-4 h-4 text-slate-600" />
              )}
              <span>Cetak</span>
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
                <label
                  htmlFor="custom-date-from"
                  className="text-xs font-semibold text-slate-600"
                >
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
                <label
                  htmlFor="custom-date-to"
                  className="text-xs font-semibold text-slate-600"
                >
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
                    setDraftStartDate(toLocalIsoDate(new Date(now.getFullYear(), now.getMonth(), 1)));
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

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Uang Masuk</span>
              <Wallet className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-[28px] font-bold text-slate-900 leading-tight tabular-nums">
              {formatRupiah(filteredTotals.total)}
            </p>
            <p className="text-xs font-semibold text-green-700 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{data.cashInDeltaLabel}</span>
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Jumlah Transaksi</span>
              <ReceiptText className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-[28px] font-bold text-slate-900 leading-tight tabular-nums">
              {filteredTotals.tx} nota
            </p>
            <p className="text-xs text-slate-500">rata-rata {data.avgOrdersPerDay} nota per hari</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Rata-rata per Nota</span>
              <FileText className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-[28px] font-bold text-slate-900 leading-tight tabular-nums">
              {formatRupiah(data.avgPerOrder)}
            </p>
            <p className="text-xs text-slate-500">{data.avgPerOrderNote}</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Belum Lunas / Piutang</span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-[28px] font-bold text-slate-900 leading-tight tabular-nums">
              {formatRupiah(
                data.isFromBackend
                  ? data.unpaidTotal
                  : unpaidOrders.reduce((s, o) => s + o.totalPrice, 0) || data.unpaidTotal
              )}
            </p>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Badge variant="warning">
                {data.isFromBackend
                  ? `${unpaidOrders.length} nota`
                  : `${unpaidOrders.length || data.unpaidCount} nota`}
              </Badge>
              <span>tertagih saat diambil</span>
            </div>
          </div>
        </div>

        {/* Row 2: Tren Omzet Harian + Layanan Terlaris */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-4">
          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Tren Omzet Harian</h2>
                <p className="text-xs text-slate-500">
                  November 2026 dibanding Oktober 2026
                </p>
              </div>
              <div className="bg-slate-100 p-1 rounded-lg inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setGranularity('day')}
                  className={cn(
                    'h-7 px-3 rounded-[6px] text-xs transition-all',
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
                    'h-7 px-3 rounded-[6px] text-xs transition-all',
                    granularity === 'week'
                      ? 'bg-white text-slate-900 font-semibold shadow-sm'
                      : 'text-slate-600 font-medium'
                  )}
                >
                  Mingguan
                </button>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartPoints.w} ${chartPoints.h + 24}`}
                className="w-full min-w-[480px] h-[210px]"
              >
                {[0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = chartPoints.h - 16 - ratio * (chartPoints.h - 32);
                  return (
                    <line
                      key={ratio}
                      x1={24}
                      y1={y}
                      x2={chartPoints.w - 24}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray="3 3"
                    />
                  );
                })}

                <polyline
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                  points={chartPoints.prevCoords.map((c) => `${c.x},${c.y}`).join(' ')}
                />

                <polyline
                  fill="none"
                  stroke="#1D63B8"
                  strokeWidth="2.5"
                  points={chartPoints.currentCoords.map((c) => `${c.x},${c.y}`).join(' ')}
                />

                {chartPoints.currentCoords.map((c, idx) => (
                  <g key={idx}>
                    <circle cx={c.x} cy={c.y} r="3.5" fill="#1D63B8" />
                    {(idx % 3 === 0 || idx === chartPoints.currentCoords.length - 1) && (
                      <text
                        x={c.x}
                        y={chartPoints.h + 12}
                        textAnchor="middle"
                        className="fill-slate-400 text-[10px]"
                      >
                        {chartPoints.series[idx].label}
                      </text>
                    )}
                  </g>
                ))}
              </svg>
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-slate-500">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-brand-600 inline-block" />
                  <span>Periode ini ({data.periodLabel})</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 border-t border-dashed border-slate-400 inline-block" />
                  <span>Periode sebelumnya ({data.previousPeriodLabel})</span>
                </span>
              </div>
              <span className="tabular-nums">{data.peakDayLabel}</span>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Layanan Terlaris</h2>
              <p className="text-xs text-slate-500">
                Berdasarkan jumlah nota · {data.periodLabel}
              </p>
            </div>

            <div className="flex flex-col gap-3.5">
              {data.serviceDistribution.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  Belum ada pesanan pada periode ini.
                </p>
              ) : (
                data.serviceDistribution.map((item) => (
                  <div key={item.code} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="font-semibold text-slate-800">{item.name}</span>
                      <span className="text-slate-600 tabular-nums">
                        {item.orders} nota · <strong className="text-slate-900">{item.percentage}%</strong>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-brand-600"
                        style={{ width: `${Math.min(100, item.percentage * 2)}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="mt-auto rounded-lg bg-slate-100 px-3.5 py-2.5 text-xs text-slate-600 leading-[18px]">
              {data.serviceInsight}
            </div>
          </section>
        </div>

        {/* Row 3: Prediksi Permintaan (Target kg & nota DS) + Piutang */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-4">
          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Prediksi Permintaan 7 Hari ke Depan
                </h2>
                <p className="text-xs text-slate-500">
                  Target beban cucian harian (`Total_Berat_kg` &amp; `Total_Transaksi`)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="bg-slate-100 p-1 rounded-lg inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setLoadMetric('WEIGHT')}
                    className={cn(
                      'h-7 px-2.5 rounded-[6px] text-xs transition-all',
                      loadMetric === 'WEIGHT'
                        ? 'bg-white text-slate-900 font-semibold shadow-sm'
                        : 'text-slate-600 font-medium'
                    )}
                  >
                    Berat (kg)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLoadMetric('ORDERS')}
                    className={cn(
                      'h-7 px-2.5 rounded-[6px] text-xs transition-all',
                      loadMetric === 'ORDERS'
                        ? 'bg-white text-slate-900 font-semibold shadow-sm'
                        : 'text-slate-600 font-medium'
                    )}
                  >
                    Nota
                  </button>
                </div>
                <Badge variant={data.loadSource === 'MODEL' ? 'info' : 'warning'}>
                  {data.loadSource === 'MODEL' ? 'Prediksi ML' : 'Baseline 4 Minggu'}
                </Badge>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-2.5 items-end h-[170px] pt-6">
              {data.loadProjection.map((day) => {
                const metricVal =
                  loadMetric === 'WEIGHT' ? day.predictedWeightKg : day.predictedOrders;
                const heightPct = Math.round((metricVal / maxLoadValue) * 100);
                return (
                  <div
                    key={day.dayLabel}
                    className="flex flex-col items-center gap-1 h-full justify-end"
                  >
                    <span className="text-xs font-bold text-slate-700 tabular-nums">
                      {loadMetric === 'WEIGHT'
                        ? `${Math.round(day.predictedWeightKg)}kg`
                        : day.predictedOrders}
                    </span>
                    <div
                      className={cn(
                        'w-full rounded-t-lg transition-all',
                        day.isPeak ? 'bg-brand-600' : 'bg-brand-100'
                      )}
                      style={{ height: `${Math.max(24, heightPct * 0.65)}%` }}
                    />
                    <span
                      className={cn(
                        'text-[11px] whitespace-nowrap',
                        day.isPeak ? 'font-bold text-slate-900' : 'text-slate-500'
                      )}
                    >
                      {day.dayLabel}
                    </span>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {loadMetric === 'WEIGHT'
                        ? `${day.predictedOrders} nota`
                        : `${Math.round(day.predictedWeightKg)} kg`}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl bg-brand-50 border border-brand-100 px-4 py-3 text-xs leading-[18px]">
              <p className="font-bold text-slate-900">{data.loadInsightTitle}</p>
              <p className="text-slate-600 mt-0.5">{data.loadInsightDesc}</p>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3">
            <h2 className="text-base font-semibold text-slate-900">Piutang perlu ditagih</h2>

            <div className="divide-y divide-slate-100">
              {unpaidOrders.slice(0, 3).map((order) => (
                <div key={order.id} className="py-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {order.customerName}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      #{order.orderCode} · {order.status === 'READY_PICKUP' ? 'Siap ambil' : 'Proses'}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                    {formatRupiah(order.totalPrice)}
                  </span>
                </div>
              ))}
            </div>

            <Link
              to="/pesanan?payment=UNPAID"
              className="mt-auto inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline pt-1"
            >
              <ChevronRight className="w-3.5 h-3.5" />
              <span>Lihat semua nota belum lunas ({unpaidOrders.length})</span>
            </Link>
          </section>
        </div>

        {/* Row 4: Pelanggan Berisiko Churn (Integrasi Output Model Churn CS042-42 / CS042-82) */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <UserX className="w-4 h-4 text-rose-600" />
                <span>Pelanggan Berisiko Churn (Prioritas Retensi)</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Deteksi model klasifikasi Churn (11 fitur RFM DS · Recency, Frequency, Monetary)
              </p>
            </div>
            <Badge variant="info">Model Churn ML</Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {visibleChurnRisks.map((cust) => {
              const waRetentionMsg =
                `Halo Kak ${cust.customerName}, apa kabar? Sudah beberapa minggu kami tidak menerima cucian Kakak di JB Laundry. ` +
                `Jika sedang menumpuk cucian, kami siap jemput gratis area Duren Sawit hari ini. Balas pesan ini ya Kak!`;
              return (
                <div
                  key={cust.id}
                  className="rounded-xl border border-slate-200 p-4 flex flex-col gap-3 bg-slate-50/50"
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
                    <Badge
                      variant={
                        cust.riskLevel === 'HIGH'
                          ? 'danger'
                          : cust.riskLevel === 'MEDIUM'
                          ? 'warning'
                          : 'success'
                      }
                    >
                      {cust.riskLevel} · {Math.round(cust.churnProbability * 100)}%
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 tabular-nums">
                      Total: {formatRupiah(cust.totalBelanjaRp)}
                    </span>
                    <a
                      href={toWhatsAppLink(cust.customerPhone, waRetentionMsg)}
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
              Menampilkan {visibleChurnRisks.length} dari {data.churnRisks.length} pelanggan berisiko churn
            </span>
            {data.churnRisks.length > 3 && (
              remainingChurnCount > 0 ? (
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
              )
            )}
          </div>
        </section>

        {/* Row 5: Rekap Kas Harian per Metode Pembayaran */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Rekap Kas Harian per Metode Pembayaran
              </h2>
              <p className="text-xs text-slate-500">Hanya nota yang sudah lunas</p>
            </div>

            <div className="no-print flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={isPreparingPrint}
                onClick={() => void handleDownloadReport()}
              >
                {isPreparingPrint ? (
                  <Loader2 className="w-3.5 h-3.5 text-slate-600 animate-spin" />
                ) : (
                  <Printer className="w-3.5 h-3.5 text-slate-600" />
                )}
                <span>Cetak</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={isPreparingPrint}
                onClick={() => void handleDownloadReport()}
              >
                {isPreparingPrint ? (
                  <Loader2 className="w-3.5 h-3.5 text-slate-600 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-slate-600" />
                )}
                <span>{isPreparingPrint ? 'Menyiapkan...' : 'Unduh PDF'}</span>
              </Button>
            </div>
          </div>

          {data.isFromBackend && data.transactionCount === 0 && (
            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              {cashReport?.empty_message ||
                `Nihil transaksi: tidak ada kas masuk pada periode ${data.periodLabel}.`}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-5">Tanggal</th>
                  <th className="py-3 px-4 text-right">Jumlah nota</th>
                  <th className="py-3 px-4 text-right">Tunai</th>
                  <th className="py-3 px-4 text-right">QRIS</th>
                  <th className="py-3 px-4 text-right">Transfer BCA</th>
                  <th className="py-3 px-5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {paginatedDailyRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 px-5 text-center text-xs text-slate-500">
                      Belum ada data harian pada periode ini.
                    </td>
                  </tr>
                ) : (
                  paginatedDailyRows.map((row) => (
                    <tr key={row.dateLabel} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-semibold text-slate-900">{row.dateLabel}</td>
                      <td className="py-3 px-4 text-right text-slate-700">{row.ordersCount}</td>
                      <td className="py-3 px-4 text-right text-slate-700">{formatRupiah(row.cash)}</td>
                      <td className="py-3 px-4 text-right text-slate-700">{formatRupiah(row.qris)}</td>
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
            <span>
              {data.dailyRows.length === 0
                ? 'Menampilkan 0 hari'
                : `Menampilkan ${dailyStartIndex + 1}–${Math.min(
                    dailyStartIndex + paginatedDailyRows.length,
                    data.dailyRows.length
                  )} dari ${data.dailyRows.length} hari`}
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
              {dailyPageNumbers.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setTablePage(n)}
                  className={cn(
                    'w-8 h-8 rounded-lg text-xs font-semibold tabular-nums',
                    safeTablePage === n
                      ? 'bg-brand-600 text-white'
                      : 'border border-slate-300 text-slate-700 hover:bg-slate-50'
                  )}
                >
                  {n}
                </button>
              ))}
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

      {/* Template Print / PDF A4 (CS042-85 · Terikat ke /api/v1/reports/cash) */}
      <CashReportPrintTemplate report={effectivePrintReport} source={reportSource} />
    </AppShell>
  );
}

export default CashRecapPage;
