import { jsPDF } from 'jspdf';
import { PaymentMethod, SelectedSatuanItem, ServiceTab } from '../types/pos';
import {
  OUTLET_ADDRESS,
  OUTLET_HOURS,
  OUTLET_NAME,
  OUTLET_WA_DISPLAY,
} from '../config/outlet';
import {
  formatIndonesianDateInfo,
  formatRupiah,
  formatWeightId,
  getPaymentMethodLabel,
} from './format';

export interface ReceiptPdfInput {
  orderCode: string;
  trackingCode?: string | null;
  customerName: string;
  customerPhone?: string | null;
  serviceTab: ServiceTab;
  washModeLabel: string;
  packageLabel: string;
  weightKg: number;
  pricePerKg: number;
  rawKiloanPrice: number;
  additionalFee?: number;
  customSatuanPrice?: number;
  selectedSatuan: SelectedSatuanItem[];
  customDryCleanPrice?: number;
  selectedDryClean?: SelectedSatuanItem[];
  subtotalRaw: number;
  roundingDelta: number;
  totalPrice: number;
  paymentStatus: 'PAID' | 'UNPAID';
  paymentMethod: PaymentMethod | null;
  amountPaid?: number;
  amountDue?: number;
  cashReceived: number;
  changeAmount: number;
  estimateDateLabel?: string;
  estimateTimeLabel?: string;
  notes?: string | null;
  createdAt?: string;
  createdAtLabel?: string;
  cashierName?: string;
}

const PAPER_WIDTH_MM = 80;
const MARGIN_MM = 5;
const CONTENT_WIDTH_MM = PAPER_WIDTH_MM - MARGIN_MM * 2;
const RIGHT_X_MM = PAPER_WIDTH_MM - MARGIN_MM;

function formatReceiptCreatedLabel(input: ReceiptPdfInput): string {
  if (input.createdAtLabel && input.createdAtLabel.trim()) {
    return input.createdAtLabel.trim();
  }
  const date = input.createdAt ? new Date(input.createdAt) : new Date();
  if (Number.isNaN(date.getTime())) {
    const info = formatIndonesianDateInfo(new Date());
    return `${info.shortDate} · ${info.timeWib}`;
  }
  const info = formatIndonesianDateInfo(date);
  return `${info.shortDate} · ${info.timeWib}`;
}

function buildLineItems(input: ReceiptPdfInput): Array<{ label: string; detail?: string; amount: number }> {
  const items: Array<{ label: string; detail?: string; amount: number }> = [];

  if (input.serviceTab === 'KILOAN' && input.weightKg > 0) {
    items.push({
      label: `${input.washModeLabel} (${input.packageLabel})`,
      detail: `${formatWeightId(input.weightKg)} kg x ${formatRupiah(input.pricePerKg)}`,
      amount: input.rawKiloanPrice,
    });
  }

  if ((input.additionalFee ?? 0) > 0) {
    items.push({
      label: 'Treatment Noda / Khusus',
      detail: 'Biaya per nota',
      amount: input.additionalFee ?? 0,
    });
  }

  for (const entry of input.selectedSatuan) {
    items.push({
      label: `Satuan - ${entry.item.name}`,
      detail: `${entry.quantity} pcs x ${formatRupiah(entry.item.price)}`,
      amount: entry.subtotal,
    });
  }

  if ((input.customSatuanPrice ?? 0) > 0) {
    items.push({
      label: 'Item Satuan Lainnya',
      amount: input.customSatuanPrice ?? 0,
    });
  }

  for (const entry of input.selectedDryClean ?? []) {
    items.push({
      label: `Dry Clean - ${entry.item.name}`,
      detail: `${entry.quantity} pcs x ${formatRupiah(entry.item.price)}`,
      amount: entry.subtotal,
    });
  }

  if ((input.customDryCleanPrice ?? 0) > 0) {
    items.push({
      label: 'Dry Clean Lainnya',
      amount: input.customDryCleanPrice ?? 0,
    });
  }

  if (items.length === 0) {
    items.push({
      label: `${input.washModeLabel} (${input.packageLabel})`,
      amount: input.subtotalRaw || input.totalPrice,
    });
  }

  return items;
}

function renderReceiptContent(doc: jsPDF, input: ReceiptPdfInput, dryRun: boolean): number {
  let y = 6;
  const lineGap = 3.8;

  const drawText = (
    text: string,
    x: number,
    yPos: number,
    options?: { align?: 'left' | 'center' | 'right' }
  ): void => {
    if (!dryRun) {
      doc.text(text, x, yPos, options);
    }
  };

  const drawDashedDivider = (): void => {
    if (!dryRun) {
      doc.setDrawColor(148, 163, 184);
      doc.setLineDashPattern([1, 1], 0);
      doc.line(MARGIN_MM, y, RIGHT_X_MM, y);
      doc.setLineDashPattern([], 0);
    }
    y += 3.6;
  };

  const drawKvRow = (label: string, value: string, boldValue = false): void => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const wrapped = doc.splitTextToSize(value, CONTENT_WIDTH_MM * 0.62) as string[];
    drawText(label, MARGIN_MM, y);
    doc.setFont('helvetica', boldValue ? 'bold' : 'normal');
    for (let i = 0; i < wrapped.length; i += 1) {
      drawText(wrapped[i], RIGHT_X_MM, y + i * lineGap, { align: 'right' });
    }
    y += Math.max(1, wrapped.length) * lineGap;
  };

  // Kop thermal 80mm
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  drawText(OUTLET_NAME.toUpperCase(), PAPER_WIDTH_MM / 2, y, { align: 'center' });
  y += 4.3;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const addressLines = doc.splitTextToSize(OUTLET_ADDRESS, CONTENT_WIDTH_MM) as string[];
  for (const line of addressLines) {
    drawText(line, PAPER_WIDTH_MM / 2, y, { align: 'center' });
    y += 3.3;
  }
  const waLines = doc.splitTextToSize(`WA: ${OUTLET_WA_DISPLAY}`, CONTENT_WIDTH_MM) as string[];
  for (const line of waLines) {
    drawText(line, PAPER_WIDTH_MM / 2, y, { align: 'center' });
    y += 3.3;
  }
  drawText(OUTLET_HOURS, PAPER_WIDTH_MM / 2, y, { align: 'center' });
  y += 3.5;

  drawDashedDivider();

  // Metadata Nota
  doc.setTextColor(15, 23, 42);
  const isPartialPaid = input.paymentStatus === 'UNPAID' && (input.amountPaid ?? 0) > 0;
  const paymentBadgeText =
    input.paymentStatus === 'PAID'
      ? 'LUNAS'
      : isPartialPaid
      ? 'DP / CICILAN'
      : 'BELUM LUNAS';

  drawKvRow('No. Nota', `#${input.orderCode}`, true);
  if (input.trackingCode) {
    drawKvRow('Kode Lacak', input.trackingCode, true);
  }
  drawKvRow('Tanggal', formatReceiptCreatedLabel(input));
  drawKvRow('Pelanggan', input.customerName || 'Pelanggan', true);
  if (input.customerPhone) {
    drawKvRow('No. HP / WA', input.customerPhone);
  }
  if (input.cashierName) {
    drawKvRow('Kasir', input.cashierName);
  }
  drawKvRow('Status Bayar', paymentBadgeText, true);

  y += 0.8;
  drawDashedDivider();

  // Rincian Layanan
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  drawText('RINCIAN LAYANAN', MARGIN_MM, y);
  y += 4;

  const lineItems = buildLineItems(input);
  for (const item of lineItems) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    const labelLines = doc.splitTextToSize(item.label, CONTENT_WIDTH_MM * 0.64) as string[];
    drawText(labelLines[0], MARGIN_MM, y);
    drawText(formatRupiah(item.amount), RIGHT_X_MM, y, { align: 'right' });
    y += 3.6;

    for (let i = 1; i < labelLines.length; i += 1) {
      drawText(labelLines[i], MARGIN_MM, y);
      y += 3.6;
    }

    if (item.detail) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      drawText(item.detail, MARGIN_MM, y);
      y += 3.5;
    }
  }

  y += 0.6;
  drawDashedDivider();

  // Ringkasan Pembayaran
  doc.setTextColor(15, 23, 42);
  drawKvRow('Subtotal', formatRupiah(input.subtotalRaw));
  if (input.roundingDelta !== 0) {
    drawKvRow('Pembulatan', formatRupiah(input.roundingDelta));
  }

  y += 0.6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  drawText('TOTAL TAGIHAN', MARGIN_MM, y);
  drawText(formatRupiah(input.totalPrice), RIGHT_X_MM, y, { align: 'right' });
  y += 4.6;

  drawKvRow('Metode', getPaymentMethodLabel(input.paymentMethod));

  const remainingDue =
    input.amountDue ?? Math.max(0, input.totalPrice - (input.amountPaid ?? 0));

  if (input.paymentStatus === 'PAID' && input.paymentMethod === 'CASH' && input.cashReceived > 0) {
    drawKvRow('Tunai Diterima', formatRupiah(input.cashReceived));
    drawKvRow('Kembalian', formatRupiah(input.changeAmount));
  } else if (isPartialPaid) {
    drawKvRow('DP Dibayar', formatRupiah(input.amountPaid ?? 0), true);
    drawKvRow('Sisa Tagihan', formatRupiah(remainingDue), true);
  } else if (input.paymentStatus === 'UNPAID' && remainingDue > 0) {
    drawKvRow('Sisa Tagihan', formatRupiah(remainingDue), true);
  }

  if (input.notes && input.notes.trim()) {
    y += 0.8;
    drawDashedDivider();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    drawText('Catatan:', MARGIN_MM, y);
    y += 3.4;
    doc.setFont('helvetica', 'normal');
    const noteLines = doc.splitTextToSize(input.notes.trim(), CONTENT_WIDTH_MM) as string[];
    for (const line of noteLines) {
      drawText(line, MARGIN_MM, y);
      y += 3.3;
    }
  }

  y += 1.5;
  drawDashedDivider();

  // Catatan kaki thermal
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  const terms = [
    '- Cucian yang rusak, kelunturan atau menyusut karena sifat bahan pakaian, adalah resiko konsumen.',
    '- Pengaduan atau komplain kami layani 1x24 jam setelah pengambilan. Lebih dari itu tidak kami proses.',
    '- Penggantian atas kerusakan dan kehilangan pakaian 10 kali dari harga cucian, maksimal Rp. 100.000,-',
    '- Harap hitung dan periksa jumlah pakaian pada saat sebelum pencucian. Pastikan yang Anda hitung sesuai dengan jumlah yang tertulis di nota.',
    '- Barang yang tidak diambil setelah 30 hari dari tanggal pencucian, jika terjadi kerusakan atau kehilangan kami tidak bertanggung jawab atau ganti rugi.',
  ];
  for (const term of terms) {
    const wrapped = doc.splitTextToSize(term, CONTENT_WIDTH_MM) as string[];
    for (const line of wrapped) {
      drawText(line, MARGIN_MM, y);
      y += 3.1;
    }
  }

  y += 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  drawText('Terima kasih telah memilih JB Laundry!', PAPER_WIDTH_MM / 2, y, { align: 'center' });
  y += 5;

  return y;
}

/**
 * Membangun dokumen PDF nota thermal ukuran 80mm menggunakan jsPDF.
 */
export function buildReceiptPdfDocument(input: ReceiptPdfInput): jsPDF {
  const probeDoc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [PAPER_WIDTH_MM, 300],
  });
  const computedHeight = Math.max(95, Math.ceil(renderReceiptContent(probeDoc, input, true)));

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [PAPER_WIDTH_MM, computedHeight],
  });
  renderReceiptContent(doc, input, false);
  return doc;
}

/**
 * Mengunduh nota transaksi sebagai file PDF ukuran thermal 80mm.
 */
export function downloadReceiptPdf(input: ReceiptPdfInput): string {
  const doc = buildReceiptPdfDocument(input);
  const cleanCode = (input.orderCode || 'transaksi').replace(/[^A-Za-z0-9_-]/g, '');
  const filename = `Nota-${cleanCode}.pdf`;
  doc.save(filename);
  return filename;
}
