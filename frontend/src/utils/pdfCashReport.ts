import { jsPDF } from 'jspdf';
import { CashReportData } from '../types/pos';
import { OUTLET_ADDRESS, OUTLET_WA_DISPLAY } from '../config/outlet';
import jbWordmarkPng from '../assets/brand/jb-wordmark.png';
import { formatRupiah, formatWeightId } from './format';

const PAGE_WIDTH_MM = 210;
const PAGE_HEIGHT_MM = 297;
const MARGIN_MM = 14;
const CONTENT_WIDTH_MM = PAGE_WIDTH_MM - MARGIN_MM * 2;
const BOTTOM_SAFE_Y = PAGE_HEIGHT_MM - 18;
// Rasio PNG resmi jb-wordmark.png (1355 x 298)
const WORDMARK_WIDTH_MM = 42;
const WORDMARK_HEIGHT_MM = Number(((WORDMARK_WIDTH_MM * 298) / 1355).toFixed(2));

let cachedWordmarkDataUrl: string | null | undefined;

async function loadWordmarkPngDataUrl(): Promise<string | null> {
  if (cachedWordmarkDataUrl !== undefined) {
    return cachedWordmarkDataUrl;
  }
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 1355;
        canvas.height = img.naturalHeight || 298;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        const dataUrl = canvas.toDataURL('image/png');
        cachedWordmarkDataUrl = dataUrl;
        resolve(dataUrl);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = jbWordmarkPng;
  });
}

function formatSharePercent(amount: number, total: number): string {
  if (total <= 0) return '0,0%';
  const pct = (amount / total) * 100;
  return `${pct.toLocaleString('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

function fitTextSingleLine(doc: jsPDF, text: string, maxWidth: number): string {
  if (doc.getTextWidth(text) <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 3 && doc.getTextWidth(`${trimmed}...`) > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}...`;
}

/**
 * Membangun dokumen PDF Laporan Rekapitulasi Kas ukuran A4 menggunakan jsPDF.
 */
export function buildCashReportPdfDocument(
  report: CashReportData,
  logoDataUrl?: string | null
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  let y = MARGIN_MM;

  const ensureSpace = (neededMm: number, repeatHeader?: () => void): void => {
    if (y + neededMm <= BOTTOM_SAFE_Y) return;
    doc.addPage('a4', 'portrait');
    y = MARGIN_MM;
    if (repeatHeader) {
      repeatHeader();
    }
  };

  // Kop Resmi JB Laundry: 2 kolom tegas terpisah (kiri 100mm, gutter 8mm, kanan 74mm)
  const leftMaxWidth = 100;
  const rightMaxWidth = 74;
  const rightX = PAGE_WIDTH_MM - MARGIN_MM;

  let leftY = y;
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', MARGIN_MM, y, WORDMARK_WIDTH_MM, WORDMARK_HEIGHT_MM, undefined, 'FAST');
    leftY = y + WORDMARK_HEIGHT_MM + 3.4;
  } else {
    doc.setFillColor(12, 74, 166);
    doc.roundedRect(MARGIN_MM, y, 9, 9, 1.8, 1.8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('JB', MARGIN_MM + 4.5, y + 5.8, { align: 'center' });

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(12);
    doc.text(report.report.business_name || 'JB Laundry', MARGIN_MM + 11.5, y + 6);
    leftY = y + 12.2;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  const addressLines = doc.splitTextToSize(OUTLET_ADDRESS, leftMaxWidth) as string[];
  for (const line of addressLines) {
    doc.text(line, MARGIN_MM, leftY);
    leftY += 3.6;
  }
  const waLines = doc.splitTextToSize(`WA: ${OUTLET_WA_DISPLAY}`, leftMaxWidth) as string[];
  for (const line of waLines) {
    doc.text(line, MARGIN_MM, leftY);
    leftY += 3.6;
  }

  let rightY = y + 4.2;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  const titleLines = doc.splitTextToSize(report.report.title, rightMaxWidth) as string[];
  for (const line of titleLines) {
    doc.text(line, rightX, rightY, { align: 'right' });
    rightY += 4.6;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const periodLines = doc.splitTextToSize(
    `Periode: ${report.report.period.label} (${report.report.period.days} hari)`,
    rightMaxWidth
  ) as string[];
  for (const line of periodLines) {
    doc.text(line, rightX, rightY, { align: 'right' });
    rightY += 3.8;
  }
  const generatedLines = doc.splitTextToSize(
    `Dicetak: ${report.report.generated_at_label}`,
    rightMaxWidth
  ) as string[];
  for (const line of generatedLines) {
    doc.text(line, rightX, rightY, { align: 'right' });
    rightY += 3.8;
  }

  y = Math.max(leftY, rightY) + 1.5;
  doc.setDrawColor(12, 74, 166);
  doc.setLineWidth(0.6);
  doc.line(MARGIN_MM, y, PAGE_WIDTH_MM - MARGIN_MM, y);
  doc.setLineWidth(0.2);
  y += 6;

  // 4 Kartu KPI Ringkasan
  const totalCashIn = report.summary.cash_in_total;
  const totalTransactions = report.summary.transactions;
  const avgPerTx = totalTransactions > 0 ? Math.round(totalCashIn / totalTransactions) : 0;

  const kpiCards = [
    {
      title: 'Total Kas Masuk',
      value: report.summary.cash_in_total_label,
      sub: `${totalTransactions} transaksi kas`,
    },
    {
      title: 'Total Tagihan Order',
      value: report.operational.total_billed_label,
      sub: `${report.operational.orders} order aktif`,
    },
    {
      title: 'Rata-rata / Transaksi',
      value: formatRupiah(avgPerTx),
      sub: `${formatWeightId(report.operational.total_weight_kg)} kg total berat`,
    },
    {
      title: 'Sisa Piutang',
      value: report.operational.outstanding_label,
      sub: 'Order belum lunas',
    },
  ];

  const cardGap = 3;
  const cardWidth = (CONTENT_WIDTH_MM - cardGap * 3) / 4;
  const cardHeight = 19;

  for (let i = 0; i < kpiCards.length; i += 1) {
    const cx = MARGIN_MM + i * (cardWidth + cardGap);
    const card = kpiCards[i];
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(cx, y, cardWidth, cardHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(card.title, cx + 2.5, y + 4.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(fitTextSingleLine(doc, card.value, cardWidth - 5), cx + 2.5, y + 11.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(fitTextSingleLine(doc, card.sub, cardWidth - 5), cx + 2.5, y + 16);
  }
  y += cardHeight + 7;

  // Seksi 1: Ringkasan per Metode Pembayaran
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Ringkasan Kas Masuk per Metode Pembayaran', MARGIN_MM, y);
  y += 4;

  const drawMethodHeader = (): void => {
    doc.setFillColor(241, 245, 249);
    doc.rect(MARGIN_MM, y, CONTENT_WIDTH_MM, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('Metode Pembayaran', MARGIN_MM + 3, y + 4.7);
    doc.text('Transaksi', MARGIN_MM + 112, y + 4.7, { align: 'right' });
    doc.text('Jumlah', MARGIN_MM + 154, y + 4.7, { align: 'right' });
    doc.text('Porsi', PAGE_WIDTH_MM - MARGIN_MM - 3, y + 4.7, { align: 'right' });
    y += 7;
  };

  drawMethodHeader();

  for (const row of report.by_method) {
    ensureSpace(7, drawMethodHeader);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(row.label, MARGIN_MM + 3, y + 4.5);
    doc.text(String(row.transactions), MARGIN_MM + 112, y + 4.5, { align: 'right' });
    doc.text(row.amount_label, MARGIN_MM + 154, y + 4.5, { align: 'right' });
    doc.text(formatSharePercent(row.amount, totalCashIn), PAGE_WIDTH_MM - MARGIN_MM - 3, y + 4.5, {
      align: 'right',
    });
    doc.setDrawColor(226, 232, 240);
    doc.line(MARGIN_MM, y + 6.5, PAGE_WIDTH_MM - MARGIN_MM, y + 6.5);
    y += 6.5;
  }

  doc.setFillColor(248, 250, 252);
  doc.rect(MARGIN_MM, y, CONTENT_WIDTH_MM, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Total Kas Masuk', MARGIN_MM + 3, y + 4.7);
  doc.text(String(totalTransactions), MARGIN_MM + 112, y + 4.7, { align: 'right' });
  doc.text(report.summary.cash_in_total_label, MARGIN_MM + 154, y + 4.7, { align: 'right' });
  doc.text(totalCashIn > 0 ? '100,0%' : '0,0%', PAGE_WIDTH_MM - MARGIN_MM - 3, y + 4.7, {
    align: 'right',
  });
  y += 12;

  // Seksi 2: Rekap Harian per Metode
  const isLongDailyRange = report.daily.length > 31;
  const displayedDaily = isLongDailyRange
    ? report.daily.filter((d) => d.transactions > 0)
    : report.daily;

  ensureSpace(24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Rekap Harian (${report.report.period.label})`, MARGIN_MM, y);
  if (isLongDailyRange) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Menampilkan ${displayedDaily.length} hari aktif dari ${report.daily.length} hari`,
      PAGE_WIDTH_MM - MARGIN_MM,
      y,
      { align: 'right' }
    );
  }
  y += 4;

  const drawDailyHeader = (): void => {
    doc.setFillColor(241, 245, 249);
    doc.rect(MARGIN_MM, y, CONTENT_WIDTH_MM, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('Tanggal', MARGIN_MM + 2.5, y + 4.7);
    doc.text('Tx', MARGIN_MM + 66, y + 4.7, { align: 'right' });
    doc.text('Tunai', MARGIN_MM + 95, y + 4.7, { align: 'right' });
    doc.text('QRIS', MARGIN_MM + 123, y + 4.7, { align: 'right' });
    doc.text('Transfer BCA', MARGIN_MM + 152, y + 4.7, { align: 'right' });
    doc.text('Total', PAGE_WIDTH_MM - MARGIN_MM - 2.5, y + 4.7, { align: 'right' });
    y += 7;
  };

  if (displayedDaily.length === 0) {
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(MARGIN_MM, y, CONTENT_WIDTH_MM, 10, 1.5, 1.5, 'S');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      report.empty_message || 'Tidak ada transaksi harian pada periode ini.',
      MARGIN_MM + 3,
      y + 6.2
    );
    y += 14;
  } else {
    drawDailyHeader();
    for (const row of displayedDaily) {
      ensureSpace(6.5, drawDailyHeader);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(fitTextSingleLine(doc, row.label, 52), MARGIN_MM + 2.5, y + 4.4);
      doc.text(String(row.transactions), MARGIN_MM + 66, y + 4.4, { align: 'right' });
      doc.text(formatRupiah(row.cash), MARGIN_MM + 95, y + 4.4, { align: 'right' });
      doc.text(formatRupiah(row.qris), MARGIN_MM + 123, y + 4.4, { align: 'right' });
      doc.text(formatRupiah(row.bca_transfer), MARGIN_MM + 152, y + 4.4, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(row.total_label, PAGE_WIDTH_MM - MARGIN_MM - 2.5, y + 4.4, { align: 'right' });
      doc.setDrawColor(226, 232, 240);
      doc.line(MARGIN_MM, y + 6.2, PAGE_WIDTH_MM - MARGIN_MM, y + 6.2);
      y += 6.2;
    }

    ensureSpace(8);
    const methodAmount = (method: 'CASH' | 'QRIS' | 'BCA_TRANSFER'): number =>
      report.by_method.find((m) => m.method === method)?.amount ?? 0;

    doc.setFillColor(248, 250, 252);
    doc.rect(MARGIN_MM, y, CONTENT_WIDTH_MM, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text('Total Periode', MARGIN_MM + 2.5, y + 4.7);
    doc.text(String(totalTransactions), MARGIN_MM + 66, y + 4.7, { align: 'right' });
    doc.text(formatRupiah(methodAmount('CASH')), MARGIN_MM + 95, y + 4.7, { align: 'right' });
    doc.text(formatRupiah(methodAmount('QRIS')), MARGIN_MM + 123, y + 4.7, { align: 'right' });
    doc.text(formatRupiah(methodAmount('BCA_TRANSFER')), MARGIN_MM + 152, y + 4.7, { align: 'right' });
    doc.text(report.summary.cash_in_total_label, PAGE_WIDTH_MM - MARGIN_MM - 2.5, y + 4.7, {
      align: 'right',
    });
    y += 12;
  }

  // Seksi 3: Rincian Transaksi Kas Masuk
  ensureSpace(24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Rincian Transaksi Kas Masuk (${totalTransactions} transaksi)`, MARGIN_MM, y);
  y += 4;

  const drawTxHeader = (): void => {
    doc.setFillColor(241, 245, 249);
    doc.rect(MARGIN_MM, y, CONTENT_WIDTH_MM, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('No', MARGIN_MM + 2, y + 4.7);
    doc.text('Waktu', MARGIN_MM + 10, y + 4.7);
    doc.text('No. Nota', MARGIN_MM + 39, y + 4.7);
    doc.text('Pelanggan', MARGIN_MM + 72, y + 4.7);
    doc.text('Layanan', MARGIN_MM + 104, y + 4.7);
    doc.text('Metode', MARGIN_MM + 141, y + 4.7);
    doc.text('Nominal', PAGE_WIDTH_MM - MARGIN_MM - 2, y + 4.7, { align: 'right' });
    y += 7;
  };

  if (report.is_empty || report.transactions.length === 0) {
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(MARGIN_MM, y, CONTENT_WIDTH_MM, 10, 1.5, 1.5, 'S');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      report.empty_message || `Nihil transaksi pada periode ${report.report.period.label}.`,
      MARGIN_MM + 3,
      y + 6.2
    );
    y += 14;
  } else {
    drawTxHeader();
    for (const tx of report.transactions) {
      ensureSpace(6.2, drawTxHeader);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(String(tx.no), MARGIN_MM + 2, y + 4.3);
      doc.text(fitTextSingleLine(doc, tx.paid_at_label, 27), MARGIN_MM + 10, y + 4.3);
      doc.setFont('helvetica', 'bold');
      doc.text(fitTextSingleLine(doc, tx.order_code, 31), MARGIN_MM + 39, y + 4.3);
      doc.setFont('helvetica', 'normal');
      doc.text(fitTextSingleLine(doc, tx.customer_name, 30), MARGIN_MM + 72, y + 4.3);
      doc.text(fitTextSingleLine(doc, tx.service_label, 35), MARGIN_MM + 104, y + 4.3);
      doc.text(fitTextSingleLine(doc, tx.payment_method_label, 20), MARGIN_MM + 141, y + 4.3);
      doc.setFont('helvetica', 'bold');
      doc.text(tx.amount_label, PAGE_WIDTH_MM - MARGIN_MM - 2, y + 4.3, { align: 'right' });
      doc.setDrawColor(226, 232, 240);
      doc.line(MARGIN_MM, y + 6, PAGE_WIDTH_MM - MARGIN_MM, y + 6);
      y += 6;
    }
  }

  // Footer dan nomor halaman di semua halaman
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(MARGIN_MM, PAGE_HEIGHT_MM - 13, PAGE_WIDTH_MM - MARGIN_MM, PAGE_HEIGHT_MM - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'JB Laundry POS | Pembayaran tercatat (order dibatalkan tidak dihitung).',
      MARGIN_MM,
      PAGE_HEIGHT_MM - 8.5
    );
    doc.text(`Halaman ${p} dari ${pageCount}`, PAGE_WIDTH_MM - MARGIN_MM, PAGE_HEIGHT_MM - 8.5, {
      align: 'right',
    });
  }

  return doc;
}

/**
 * Mengunduh Laporan Rekap Kas sebagai file PDF A4 langsung ke perangkat pengguna.
 */
export async function downloadCashReportPdf(report: CashReportData): Promise<string> {
  const logoDataUrl = await loadWordmarkPngDataUrl();
  const doc = buildCashReportPdfDocument(report, logoDataUrl);
  const { from, to } = report.report.period;
  const filename =
    from === to
      ? `Laporan-Rekap-Kas-${from}.pdf`
      : `Laporan-Rekap-Kas-${from}_sd_${to}.pdf`;
  doc.save(filename);
  return filename;
}
