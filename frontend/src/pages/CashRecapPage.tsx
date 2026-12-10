import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import {
  CashReportData,
  ChurnRiskCustomer,
  DashboardData,
  DashboardPeriod,
  OrderRecord,
  PaymentMethod,
  PredictChurnRequest,
} from '../types/pos';
import {
  formatRupiah,
  formatWeightId,
  getPaymentMethodLabel,
  normalizePhone,
  toWhatsAppLink,
} from '../utils/format';
import {
  fetchCashReport,
  fetchDashboardLoadProjection,
  fetchDashboardRevenueTrend,
  fetchDashboardServiceDistribution,
  fetchDashboardSummary,
  predictCustomerChurn,
} from '../services/posApi';

const SAMPLE_CHURN_PROFILES: ChurnRiskCustomer[] = [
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
    rfmFeatures: {
      frequency: 8,
      total_belanja_rp: 420000,
      rata_belanja_rp: 52500,
      total_berat_kg: 48,
      rata_berat_kg: 6,
      rasio_express_kilat: 0.25,
      rasio_satuan: 0.12,
      freq_layanan_tambahan: 2,
      rata_jeda_hari: 11,
      recency_hari: 38,
      tenure_hari: 120,
    },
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
    rfmFeatures: {
      frequency: 5,
      total_belanja_rp: 275000,
      rata_belanja_rp: 55000,
      total_berat_kg: 27.5,
      rata_berat_kg: 5.5,
      rasio_express_kilat: 0.4,
      rasio_satuan: 0.2,
      freq_layanan_tambahan: 1,
      rata_jeda_hari: 14,
      recency_hari: 29,
      tenure_hari: 90,
    },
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
    rfmFeatures: {
      frequency: 4,
      total_belanja_rp: 196000,
      rata_belanja_rp: 49000,
      total_berat_kg: 24,
      rata_berat_kg: 6,
      rasio_express_kilat: 0.25,
      rasio_satuan: 0,
      freq_layanan_tambahan: 1,
      rata_jeda_hari: 16,
      recency_hari: 21,
      tenure_hari: 75,
    },
  },
  {
    id: 'churn-4',
    customerName: 'Bambang Hartono',
    customerPhone: '081288881004',
    frequency: 6,
    recencyHari: 16,
    totalBelanjaRp: 312000,
    churnProbability: 0.34,
    riskLevel: 'LOW',
    recommendedAction: 'Pertahankan layanan & kirim link form pick-up praktis.',
    rfmFeatures: {
      frequency: 6,
      total_belanja_rp: 312000,
      rata_belanja_rp: 52000,
      total_berat_kg: 36,
      rata_berat_kg: 6,
      rasio_express_kilat: 0.5,
      rasio_satuan: 0.16,
      freq_layanan_tambahan: 2,
      rata_jeda_hari: 10,
      recency_hari: 16,
      tenure_hari: 80,
    },
  },
];

const FALLBACK_DASHBOARD: DashboardData = {
  periodLabel: '30 Hari Terakhir (Offline)',
  previousPeriodLabel: 'Periode sebelumnya',
  totalCashIn: 18465000,
  totalBilled: 19700000,
  totalOrdersCount: 429,
  totalWeightKg: 1945.5,
  cashInDeltaLabel: 'Pratinjau offline (server tidak terjangkau)',
  transactionCount: 412,
  avgOrdersPerDay: 17,
  avgPerOrder: 44800,
  avgPerOrderNote: 'rata-rata kas masuk per transaksi',
  unpaidTotal: 1235000,
  unpaidCount: 17,
  methodBreakdown: {
    CASH: { amount: 9840000, transactions: 226 },
    QRIS: { amount: 5910000, transactions: 128 },
    BCA_TRANSFER: { amount: 2715000, transactions: 58 },
  },
  trendSeries: [
    { label: '1 Nov', current: 910000, previous: 860000, billed: 980000, orders: 19, weightKg: 88, cash: 490000, qris: 290000, bcaTransfer: 130000, transactions: 18 },
    { label: '3 Nov', current: 610000, previous: 580000, billed: 650000, orders: 15, weightKg: 64, cash: 320000, qris: 200000, bcaTransfer: 90000, transactions: 14 },
    { label: '5 Nov', current: 660000, previous: 610000, billed: 710000, orders: 16, weightKg: 70, cash: 350000, qris: 210000, bcaTransfer: 100000, transactions: 15 },
    { label: '7 Nov', current: 760000, previous: 710000, billed: 805000, orders: 17, weightKg: 76, cash: 410000, qris: 240000, bcaTransfer: 110000, transactions: 16 },
    { label: '9 Nov', current: 730000, previous: 640000, billed: 760000, orders: 16, weightKg: 72, cash: 380000, qris: 230000, bcaTransfer: 120000, transactions: 15 },
    { label: '11 Nov', current: 960000, previous: 890000, billed: 1020000, orders: 21, weightKg: 94, cash: 510000, qris: 310000, bcaTransfer: 140000, transactions: 20 },
    { label: '13 Nov', current: 980000, previous: 930000, billed: 1040000, orders: 22, weightKg: 98, cash: 520000, qris: 310000, bcaTransfer: 150000, transactions: 21 },
    { label: '15 Nov', current: 640000, previous: 600000, billed: 690000, orders: 15, weightKg: 66, cash: 340000, qris: 200000, bcaTransfer: 100000, transactions: 14 },
    { label: '17 Nov', current: 740000, previous: 690000, billed: 790000, orders: 17, weightKg: 75, cash: 390000, qris: 230000, bcaTransfer: 120000, transactions: 16 },
    { label: '19 Nov', current: 790000, previous: 720000, billed: 840000, orders: 18, weightKg: 81, cash: 420000, qris: 250000, bcaTransfer: 120000, transactions: 17 },
    { label: '21 Nov', current: 1285000, previous: 960000, billed: 1360000, orders: 26, weightKg: 124, cash: 655000, qris: 420000, bcaTransfer: 210000, transactions: 25 },
    { label: '23 Nov', current: 925000, previous: 710000, billed: 980000, orders: 20, weightKg: 90, cash: 520000, qris: 310000, bcaTransfer: 95000, transactions: 19 },
    { label: '24 Nov', current: 745000, previous: 590000, billed: 800000, orders: 15, weightKg: 74, cash: 410000, qris: 215000, bcaTransfer: 120000, transactions: 14 },
  ],
  peakDayLabel: 'Puncak Kas Masuk: 21 Nov · Rp1.285.000',
  serviceDistribution: [
    { code: 'REGULER', name: 'Reguler (3 hari)', orders: 190, percentage: 46, weightKg: 910, billed: 7200000 },
    { code: 'EXPRESS', name: 'Express (24 jam)', orders: 99, percentage: 24, weightKg: 480, billed: 5100000 },
    { code: 'SATUAN', name: 'Satuan / Khusus', orders: 86, percentage: 21, weightKg: 340, billed: 4500000 },
    { code: 'KILAT', name: 'Kilat (12 jam)', orders: 37, percentage: 9, weightKg: 215, billed: 2900000 },
  ],
  serviceInsight: 'Reguler masih jadi andalan utama outlet.',
  loadProjection: [
    { dayLabel: 'Hari +1', predictedOrders: 18, predictedWeightKg: 112.5, isPeak: false },
    { dayLabel: 'Hari +2', predictedOrders: 17, predictedWeightKg: 105.0, isPeak: false },
    { dayLabel: 'Hari +3', predictedOrders: 24, predictedWeightKg: 151.2, isPeak: true },
    { dayLabel: 'Hari +4', predictedOrders: 27, predictedWeightKg: 172.8, isPeak: true },
    { dayLabel: 'Hari +5', predictedOrders: 21, predictedWeightKg: 132.0, isPeak: false },
    { dayLabel: 'Hari +6', predictedOrders: 15, predictedWeightKg: 94.5, isPeak: false },
    { dayLabel: 'Hari +7', predictedOrders: 17, predictedWeightKg: 107.0, isPeak: false },
  ],
  loadSource: 'BASELINE',
  loadInsightTitle: 'Proyeksi beban cucian 7 hari ke depan',
  loadInsightDesc:
    'Gunakan proyeksi ini untuk menyiapkan staf shift siang dan stok deterjen sebelum hari puncak.',
  churnRisks: SAMPLE_CHURN_PROFILES,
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

function buildCustomerRfmCandidates(orders: OrderRecord[]): ChurnRiskCustomer[] {
  const validOrders = orders.filter((o) => o.status !== 'CANCELLED');
  if (validOrders.length === 0) return SAMPLE_CHURN_PROFILES;

  const grouped = new Map<string, OrderRecord[]>();
  for (const order of validOrders) {
    const key = normalizePhone(order.customerPhone) || order.customerName.toLowerCase();
    const list = grouped.get(key) ?? [];
    list.push(order);
    grouped.set(key, list);
  }

  const derived: ChurnRiskCustomer[] = [];
  grouped.forEach((custOrders, key) => {
    const first = custOrders[0];
    const frequency = custOrders.length;
    const totalBelanja = custOrders.reduce((sum, o) => sum + o.totalPrice, 0);
    const totalBerat = custOrders.reduce((sum, o) => sum + (o.weightKg || 0), 0);
    const expressKilatCount = custOrders.filter(
      (o) => /express|kilat/i.test(o.packageLabel)
    ).length;
    const satuanCount = custOrders.filter((o) => o.serviceTab === 'SATUAN').length;
    const extraCount = custOrders.filter((o) => (o.additionalFee ?? 0) > 0).length;

    const rfmFeatures: PredictChurnRequest = {
      frequency,
      total_belanja_rp: totalBelanja,
      rata_belanja_rp: Math.round(totalBelanja / frequency),
      total_berat_kg: Number(totalBerat.toFixed(2)),
      rata_berat_kg: Number((totalBerat / frequency).toFixed(2)),
      rasio_express_kilat: Number((expressKilatCount / frequency).toFixed(2)),
      rasio_satuan: Number((satuanCount / frequency).toFixed(2)),
      freq_layanan_tambahan: extraCount,
      rata_jeda_hari: frequency > 1 ? 7 : -1,
      recency_hari: 1,
      tenure_hari: Math.max(1, frequency * 7),
    };

    derived.push({
      id: `live-${key}`,
      customerName: first.customerName,
      customerPhone: first.customerPhone,
      frequency,
      recencyHari: rfmFeatures.recency_hari,
      totalBelanjaRp: totalBelanja,
      churnProbability: 0,
      riskLevel: 'LOW',
      recommendedAction: 'Menghitung rekomendasi dari model churn...',
      rfmFeatures,
    });
  });

  // Gabungkan pelanggan live + sampel bila pelanggan unik masih sedikit (<3) agar pemilik tetap bisa uji model churn
  return derived.length >= 3 ? derived.slice(0, 6) : [...derived, ...SAMPLE_CHURN_PROFILES.slice(0, 4 - derived.length)];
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
  const [loadMetric, setLoadMetric] = useState<'ORDERS' | 'WEIGHT'>('WEIGHT');
  const [tablePage, setTablePage] = useState<number>(1);
  const [visibleChurnCount, setVisibleChurnCount] = useState<number>(3);

  // Interactive hover/focus state untuk tooltip grafik (review Devano - CS042-47)
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);
  const [hoveredLoadIdx, setHoveredLoadIdx] = useState<number | null>(null);
  const [hoveredServiceCode, setHoveredServiceCode] = useState<string | null>(null);

  const [data, setData] = useState<DashboardData>(FALLBACK_DASHBOARD);
  const [isLoadingDashboard, setIsLoadingDashboard] = useState<boolean>(true);
  const [cashReport, setCashReport] = useState<CashReportData | null>(null);
  const [reportSource, setReportSource] = useState<'backend' | 'fallback'>('fallback');
  const [isPreparingPrint, setIsPreparingPrint] = useState<boolean>(false);
  const [pendingPrint, setPendingPrint] = useState<boolean>(false);
  const [lastSyncedLabel, setLastSyncedLabel] = useState<string | null>(null);

  // Live Churn Prediction state (POST /api/v1/ai/predict-churn - CS042-79)
  const [churnRisks, setChurnRisks] = useState<ChurnRiskCustomer[]>(SAMPLE_CHURN_PROFILES);
  const [churnSource, setChurnSource] = useState<'MODEL' | 'FALLBACK' | 'LOCAL'>('LOCAL');
  const [isScoringChurn, setIsScoringChurn] = useState<boolean>(false);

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
        let mappedLoad = FALLBACK_DASHBOARD.loadProjection;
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

        // Bila backend tidak terjangkau sama sekali, gunakan fallback pratinjau offline
        if (!summary) {
          setData({
            ...FALLBACK_DASHBOARD,
            periodLabel: activeRange.periodLabel,
            loadProjection: mappedLoad,
            loadSource: proj?.source === 'MODEL' ? 'MODEL' : 'BASELINE',
            loadInsightDesc: proj?.warning || FALLBACK_DASHBOARD.loadInsightDesc,
            isFromBackend: false,
          });
          setLastSyncedLabel(null);
          return;
        }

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
          churnRisks,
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
  }, [activeRange.from, activeRange.to, activeRange.days, activeRange.periodLabel, granularity]);

  // Hitung skor risiko churn melalui POST /api/v1/ai/predict-churn (CS042-79)
  const runChurnPredictions = useCallback(async (showToastOnDone = false) => {
    setIsScoringChurn(true);
    const candidates = buildCustomerRfmCandidates(orders);

    try {
      const results = await Promise.all(
        candidates.map(async (cust) => {
          if (!cust.rfmFeatures) return { cust, usedFallback: true, ok: false };
          try {
            const pred = await predictCustomerChurn(cust.rfmFeatures);
            const normalizedRisk = (pred.risk_level || 'LOW').toUpperCase();
            const riskLevel: ChurnRiskCustomer['riskLevel'] =
              normalizedRisk === 'HIGH'
                ? 'HIGH'
                : normalizedRisk === 'MEDIUM'
                ? 'MEDIUM'
                : 'LOW';

            return {
              ok: true,
              usedFallback: Boolean(pred.is_fallback),
              cust: {
                ...cust,
                churnProbability: Number(pred.churn_probability ?? cust.churnProbability),
                riskLevel,
                recommendedAction: pred.recommended_action || cust.recommendedAction,
                isFallback: Boolean(pred.is_fallback),
              },
            };
          } catch {
            return { cust, usedFallback: true, ok: false };
          }
        })
      );

      const anySuccess = results.some((r) => r.ok);
      const anyFallback = results.some((r) => r.usedFallback);
      const sorted = results
        .map((r) => r.cust)
        .sort((a, b) => b.churnProbability - a.churnProbability);

      setChurnRisks(sorted);
      setChurnSource(!anySuccess ? 'LOCAL' : anyFallback ? 'FALLBACK' : 'MODEL');

      if (showToastOnDone) {
        pushToast(
          anySuccess ? 'success' : 'info',
          anySuccess
            ? 'Prediksi churn diperbarui'
            : 'Gagal menghubungi endpoint prediksi churn',
          anySuccess
            ? anyFallback
              ? 'Sebagian/seluruh prediksi menggunakan fallback aturan lokal backend.'
              : 'Dihitung langsung melalui POST /api/v1/ai/predict-churn.'
            : 'Menampilkan estimasi profil lokal.'
        );
      }
    } finally {
      setIsScoringChurn(false);
    }
  }, [orders, pushToast]);

  useEffect(() => {
    void runChurnPredictions(false);
  }, [runChurnPredictions]);

  const visibleChurnRisks = useMemo(
    () => churnRisks.slice(0, visibleChurnCount),
    [churnRisks, visibleChurnCount]
  );
  const remainingChurnCount = Math.max(0, churnRisks.length - visibleChurnCount);

  const filteredTotals = useMemo(() => {
    const scale = data.isFromBackend
      ? 1
      : period === 'TODAY'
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
        tx: Math.round(data.methodBreakdown.CASH.transactions * scale),
        cashSum,
        qrisSum,
        bcaSum,
      };
    }
    if (methodFilter === 'QRIS') {
      return {
        total: qrisSum,
        tx: Math.round(data.methodBreakdown.QRIS.transactions * scale),
        cashSum,
        qrisSum,
        bcaSum,
      };
    }
    if (methodFilter === 'BCA_TRANSFER') {
      return {
        total: bcaSum,
        tx: Math.round(data.methodBreakdown.BCA_TRANSFER.transactions * scale),
        cashSum,
        qrisSum,
        bcaSum,
      };
    }

    return {
      total: Math.round(data.totalCashIn * scale),
      tx: Math.round(data.transactionCount * scale),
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

  const maxLoadValue = Math.max(
    ...data.loadProjection.map((d) =>
      loadMetric === 'WEIGHT' ? d.predictedWeightKg : d.predictedOrders
    ),
    1
  );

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
        <Badge variant={data.isFromBackend ? 'success' : 'warning'}>
          {isLoadingDashboard
            ? 'Memuat data...'
            : data.isFromBackend
            ? `Tersinkron ${lastSyncedLabel ?? 'Live'}`
            : 'Pratinjau Offline'}
        </Badge>
      }
      mobileHeaderRight={
        <Badge variant={data.isFromBackend ? 'success' : 'warning'}>
          {data.isFromBackend ? 'Live' : 'Offline'}
        </Badge>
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
                  </div>
                </>
              ) : (
                <span className="text-slate-500">
                  Hover atau klik titik pada grafik di bawah untuk memeriksa detail Kas Masuk (Tunai/QRIS/BCA) dan Total Tagihan Order.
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
                  onMouseLeave={() => setHoveredTrendIdx(null)}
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

                  {/* Crosshair vertikal saat hover */}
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
                        onMouseEnter={() => setHoveredTrendIdx(idx)}
                        onClick={() => setHoveredTrendIdx(idx)}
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
                Distribusi order aktif (non-batal) · {data.periodLabel}
              </p>
            </div>

            {data.serviceDistribution.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                Belum ada order aktif pada periode ini.
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {data.serviceDistribution.map((item) => {
                  const isHovered = hoveredServiceCode === item.code;
                  return (
                    <div
                      key={item.code}
                      onMouseEnter={() => setHoveredServiceCode(item.code)}
                      onMouseLeave={() => setHoveredServiceCode(null)}
                      onClick={() =>
                        setHoveredServiceCode((prev) => (prev === item.code ? null : item.code))
                      }
                      className={cn(
                        'space-y-1.5 rounded-lg p-2 -mx-2 transition-colors cursor-pointer',
                        isHovered ? 'bg-brand-50/70' : 'hover:bg-slate-50'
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
                            isHovered ? 'bg-brand-800' : 'bg-brand-600'
                          )}
                          style={{ width: `${Math.min(100, Math.max(4, item.percentage))}%` }}
                        />
                      </div>
                      {isHovered && (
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
                  Target beban cucian harian · arahkan kursor ke batang untuk detail prediksi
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
                    Order
                  </button>
                </div>
                <Badge variant={data.loadSource === 'MODEL' ? 'info' : 'warning'}>
                  {data.loadSource === 'MODEL' ? 'Prediksi ML' : 'Baseline 4 Minggu'}
                </Badge>
              </div>
            </div>

            {/* Interactive Tooltip untuk Prediksi Permintaan */}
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
                  <span>
                    Order: <strong>{data.loadProjection[hoveredLoadIdx].predictedOrders} nota</strong>
                  </span>
                  {data.loadProjection[hoveredLoadIdx].predictedRevenueRp && (
                    <span>
                      Est. Omzet:{' '}
                      <strong>
                        {formatRupiah(data.loadProjection[hoveredLoadIdx].predictedRevenueRp!)}
                      </strong>
                    </span>
                  )}
                </div>
              </div>
            )}

            <div
              className="grid gap-2.5 items-end h-[170px] pt-6"
              style={{
                gridTemplateColumns: `repeat(${Math.max(1, data.loadProjection.length)}, minmax(0, 1fr))`,
              }}
              onMouseLeave={() => setHoveredLoadIdx(null)}
            >
              {data.loadProjection.map((day, idx) => {
                const metricVal =
                  loadMetric === 'WEIGHT' ? day.predictedWeightKg : day.predictedOrders;
                const heightPct = Math.round((metricVal / maxLoadValue) * 100);
                const isActive = hoveredLoadIdx === idx;
                return (
                  <div
                    key={day.dayLabel}
                    onMouseEnter={() => setHoveredLoadIdx(idx)}
                    onClick={() => setHoveredLoadIdx(idx)}
                    className="flex flex-col items-center gap-1 h-full justify-end cursor-pointer"
                  >
                    <span
                      className={cn(
                        'text-xs font-bold tabular-nums',
                        isActive ? 'text-brand-700' : 'text-slate-700'
                      )}
                    >
                      {loadMetric === 'WEIGHT'
                        ? `${Math.round(day.predictedWeightKg)}kg`
                        : day.predictedOrders}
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

        {/* Row 4: Pelanggan Berisiko Churn (POST /api/v1/ai/predict-churn — CS042-79) */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <UserX className="w-4 h-4 text-rose-600" />
                <span>Indikator Risiko Churn Pelanggan (Prioritas Retensi)</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Dihitung melalui Express Gateway (`POST /api/v1/ai/predict-churn`) dengan 11 fitur RFM
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Badge
                variant={
                  churnSource === 'MODEL'
                    ? 'success'
                    : churnSource === 'FALLBACK'
                    ? 'warning'
                    : 'neutral'
                }
              >
                {churnSource === 'MODEL'
                  ? 'Model Churn ML (Live)'
                  : churnSource === 'FALLBACK'
                  ? 'Fallback Aturan Lokal'
                  : 'Profil Lokal'}
              </Badge>
              <Button
                variant="secondary"
                size="sm"
                disabled={isScoringChurn}
                onClick={() => void runChurnPredictions(true)}
              >
                <RefreshCw className={cn('w-3.5 h-3.5', isScoringChurn && 'animate-spin')} />
                <span>{isScoringChurn ? 'Menghitung...' : 'Hitung Ulang'}</span>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {visibleChurnRisks.map((cust) => {
              const waRetentionMsg =
                `Halo Kak ${cust.customerName}, apa kabar? Kami dari JB Laundry ingin menyapa Kakak. ` +
                `Jika sedang ada tumpukan cucian, kami siap bantu jemput area Duren Sawit hari ini. Balas pesan ini ya Kak!`;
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

                  <p className="text-xs text-slate-600 leading-[18px]">
                    {cust.recommendedAction}
                  </p>

                  <div className="mt-auto pt-1 flex items-center justify-between gap-2">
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
              Menampilkan {visibleChurnRisks.length} dari {churnRisks.length} profil pelanggan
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
