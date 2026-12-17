import { PaymentMethod, SelectedSatuanItem, ServiceTab } from '../types/pos';

const ID_DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const ID_MONTHS_FULL = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
const ID_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];

/**
 * Memformat angka menjadi string Rupiah Indonesia, mis. Rp115.000 atau −Rp500.
 */
export function formatRupiah(amount: number): string {
  const rounded = Math.round(amount);
  const absFormatted = Math.abs(rounded).toLocaleString('id-ID');
  return rounded < 0 ? `−Rp${absFormatted}` : `Rp${absFormatted}`;
}

/**
 * Format ringkas tarif per kg untuk tampilan mobile, mis. 10000 -> "10 rb/kg".
 */
export function formatCompactRate(price: number): string {
  const thousands = price / 1000;
  const formatted = Number.isInteger(thousands)
    ? String(thousands)
    : thousands.toLocaleString('id-ID', { maximumFractionDigits: 1 });
  return `${formatted} rb/kg`;
}

/**
 * Format berat cucian bergaya Indonesia dengan koma desimal (mis. 4.7 -> "4,7").
 */
export function formatWeightId(weight: number): string {
  if (!Number.isFinite(weight) || weight <= 0) return '0';
  return Number(weight.toFixed(2)).toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

/**
 * Membersihkan input berat agar hanya berisi angka, maksimal satu pemisah desimal (, atau .),
 * serta maksimal 2 angka di belakang koma (contoh: 3,225 -> 3,22).
 */
export function sanitizeWeightInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.,]/g, '');
  if (!cleaned) return '';

  const sepIdx = cleaned.search(/[.,]/);
  if (sepIdx === -1) {
    return cleaned;
  }

  const sepChar = cleaned[sepIdx];
  const intPart = cleaned.slice(0, sepIdx) || '0';
  const fracPart = cleaned
    .slice(sepIdx + 1)
    .replace(/[.,]/g, '')
    .slice(0, 2);

  return `${intPart}${sepChar}${fracPart}`;
}

/**
 * Mengurai input berat dari pengguna (mendukung koma dan titik) dengan pembulatan
 * 1 angka di belakang koma memakai aturan half-down (mis. 3,25 -> 3,2; 3,26 -> 3,3).
 */
export function parseWeightInput(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) {
    return NaN;
  }
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return NaN;

  const [intPartStr, fracPartStr = ''] = cleaned.split('.');
  const intPart = Number(intPartStr);
  const tenths = fracPartStr.length > 0 ? Number(fracPartStr[0]) : 0;
  const remainder = fracPartStr.slice(1).replace(/0+$/, '');
  const shouldRoundUp =
    remainder.length > 0 &&
    (remainder[0] > '5' || (remainder[0] === '5' && remainder.length > 1));
  const totalTenths = intPart * 10 + tenths + (shouldRoundUp ? 1 : 0);
  return totalTenths / 10;
}

export const MAX_LAUNDRY_WEIGHT_KG = 50;

/**
 * Mengurai input nominal uang Rupiah menjadi bilangan bulat aman (maks 12 digit).
 */
export function parseRupiahInput(raw: string): number {
  const digits = raw.replace(/\D/g, '').slice(0, 12);
  if (!digits) return 0;
  return Number.parseInt(digits, 10);
}

/**
 * Membersihkan spasi, tanda hubung, dan tanda kurung dari nomor HP/WhatsApp.
 */
export function normalizePhone(raw: string): string {
  return raw.trim().replace(/[\s\-().]/g, '');
}

/**
 * Memvalidasi format nomor telepon Indonesia wajib berawalan 08 (10-15 digit).
 */
export function isValidIndonesianPhone(raw: string): boolean {
  const normalized = normalizePhone(raw);
  return /^08[0-9]{8,13}$/.test(normalized);
}

const PHONE_08_FORMAT_ERROR =
  'Nomor telepon harus diawali dengan 08 (contoh: 0812-3456-7890).';

/**
 * Memvalidasi nomor HP Indonesia berawalan 08 untuk mode mengetik langsung (live) atau submit/blur (final).
 */
export function validateIndonesianPhone08(
  raw: string,
  mode: 'live' | 'final' = 'final'
): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return mode === 'final'
      ? 'Nomor WhatsApp pelanggan wajib diisi untuk nota digital.'
      : undefined;
  }

  const cleaned = normalizePhone(trimmed);
  if (!cleaned) {
    return PHONE_08_FORMAT_ERROR;
  }

  if (cleaned.length === 1) {
    if (cleaned !== '0') {
      return PHONE_08_FORMAT_ERROR;
    }
    return mode === 'final' ? PHONE_08_FORMAT_ERROR : undefined;
  }

  if (!cleaned.startsWith('08')) {
    return PHONE_08_FORMAT_ERROR;
  }

  if (/[^0-9]/.test(cleaned)) {
    return 'Nomor telepon hanya boleh berisi angka dan diawali 08.';
  }

  if (cleaned.length > 15) {
    return 'Nomor telepon maksimal 15 digit.';
  }

  if (mode === 'final' && cleaned.length < 10) {
    return 'Nomor telepon minimal 10 digit (contoh: 0812-3456-7890).';
  }

  return undefined;
}

/**
 * Memvalidasi berat cucian kiloan (maksimal 50 kg) untuk mode live atau final.
 */
export function validateLaundryWeight(
  raw: string,
  mode: 'live' | 'final' = 'final'
): string | undefined {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) {
    return mode === 'final' ? 'Berat cucian wajib diisi dan lebih dari 0 kg.' : undefined;
  }

  const normalized = trimmed.replace(',', '.');
  if (mode === 'live' && /^\d+\.$/.test(normalized)) {
    const intPart = Number(normalized.slice(0, -1));
    if (!Number.isFinite(intPart) || intPart > MAX_LAUNDRY_WEIGHT_KG) {
      return `Berat cucian maksimal ${MAX_LAUNDRY_WEIGHT_KG} kg.`;
    }
    return undefined;
  }

  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return 'Masukkan angka berat yang valid (contoh: 3,5).';
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return 'Berat maksimal 2 angka di belakang koma (contoh: 3,25).';
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed > MAX_LAUNDRY_WEIGHT_KG) {
    return `Berat cucian maksimal ${MAX_LAUNDRY_WEIGHT_KG} kg.`;
  }

  const rounded = parseWeightInput(normalized);
  if (!Number.isFinite(rounded) || rounded > MAX_LAUNDRY_WEIGHT_KG) {
    return `Berat cucian maksimal ${MAX_LAUNDRY_WEIGHT_KG} kg.`;
  }

  if (rounded <= 0) {
    if (mode === 'live' && (normalized === '0' || normalized === '0.0')) {
      return undefined;
    }
    return 'Berat cucian harus lebih dari 0 kg setelah pembulatan (minimal 0,1 kg).';
  }

  return undefined;
}

/**
 * Mengembalikan pratinjau hasil pembulatan berat bila input memiliki 2 angka di belakang koma
 * (contoh: "3,25" -> "3,2", "3,26" -> "3,3"), atau null jika tidak perlu pratinjau.
 */
export function getRoundedWeightPreview(raw: string): string | null {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed || !/[.,]\d{2}$/.test(trimmed)) {
    return null;
  }
  if (validateLaundryWeight(trimmed, 'final')) {
    return null;
  }
  const rounded = parseWeightInput(trimmed);
  if (!Number.isFinite(rounded) || rounded <= 0) {
    return null;
  }
  return formatWeightId(rounded);
}

/**
 * Membangun tautan WhatsApp wa.me dengan nomor berawalan 62 dan pesan ter-encode.
 */
export function toWhatsAppLink(phone: string, text: string): string {
  let waNumber = normalizePhone(phone).replace(/^\+/, '');
  if (waNumber.startsWith('0')) {
    waNumber = `62${waNumber.slice(1)}`;
  }
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatClockDot(date: Date): string {
  return `${pad2(date.getHours())}.${pad2(date.getMinutes())}`;
}

/**
 * Memformat timestamp ISO/Date ke waktu WIB (jam & tanggal+jam) secara konsisten lintas device.
 */
export function formatWibDateTimeLabel(value: string | Date): {
  timeLabel: string;
  dateTimeLabel: string;
} {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return { timeLabel: '-', dateTimeLabel: '-' };
  }

  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const getPart = (type: string): string =>
      parts.find((p) => p.type === type)?.value ?? '';

    const day = Number(getPart('day'));
    const monthIdx = Math.max(0, Math.min(11, Number(getPart('month')) - 1));
    const hh = getPart('hour').padStart(2, '0');
    const mm = getPart('minute').padStart(2, '0');
    const timeLabel = `${hh}.${mm}`;
    const monthShort = ID_MONTHS_SHORT[monthIdx] || '';
    return {
      timeLabel,
      dateTimeLabel: `${day} ${monthShort} · ${timeLabel} WIB`,
    };
  } catch {
    const timeLabel = formatClockDot(date);
    const info = formatIndonesianDateInfo(date);
    return {
      timeLabel,
      dateTimeLabel: `${date.getDate()} ${ID_MONTHS_SHORT[date.getMonth()]} · ${info.timeWib}`,
    };
  }
}

/**
 * Menghasilkan label tanggal & shift operasional saat ini dalam Bahasa Indonesia.
 */
export function formatIndonesianDateInfo(date: Date): {
  headerDate: string;
  shortDate: string;
  timeWib: string;
  shiftLabel: string;
} {
  const dayName = ID_DAYS[date.getDay()];
  const dayNum = date.getDate();
  const monthFull = ID_MONTHS_FULL[date.getMonth()];
  const monthShort = ID_MONTHS_SHORT[date.getMonth()];
  const year = date.getFullYear();

  const hour = date.getHours();
  let shiftLabel = 'Shift malam';
  if (hour >= 6 && hour < 12) {
    shiftLabel = 'Shift pagi';
  } else if (hour >= 12 && hour < 17) {
    shiftLabel = 'Shift siang';
  } else if (hour >= 17 && hour < 22) {
    shiftLabel = 'Shift sore';
  }

  return {
    headerDate: `${dayName}, ${dayNum} ${monthFull} ${year}`,
    shortDate: `${dayName}, ${dayNum} ${monthShort} ${year}`,
    timeWib: `${formatClockDot(date)} WIB`,
    shiftLabel,
  };
}

/**
 * Menghitung estimasi tanggal, jam selesai, dan rentang jendela waktu berdasarkan durasi paket.
 */
export function formatCompletionEstimate(
  baseDate: Date,
  durationHours: number
): {
  dateLabel: string;
  timeLabel: string;
  windowRange: string;
} {
  const target = new Date(baseDate.getTime() + durationHours * 60 * 60 * 1000);
  const startWindow = new Date(target.getTime() - 60 * 60 * 1000);
  const endWindow = new Date(target.getTime() + 60 * 60 * 1000);

  const dayName = ID_DAYS[target.getDay()];
  const dayNum = target.getDate();
  const monthShort = ID_MONTHS_SHORT[target.getMonth()];
  const year = target.getFullYear();

  return {
    dateLabel: `${dayName}, ${dayNum} ${monthShort} ${year}`,
    timeLabel: `pukul ${formatClockDot(target)} WIB`,
    windowRange: `${formatClockDot(startWindow)}–${formatClockDot(endWindow)}`,
  };
}

/**
 * Menghasilkan pratinjau kode nota sementara berformat JBL-DDMMYY-NNN.
 */
export function generateDraftOrderCode(sequence: number, date: Date = new Date()): string {
  const dd = pad2(date.getDate());
  const mm = pad2(date.getMonth() + 1);
  const yy = String(date.getFullYear()).slice(-2);
  const seq = String(Math.max(1, sequence)).padStart(3, '0');
  return `JBL-${dd}${mm}${yy}-${seq}`;
}

export function getPaymentMethodLabel(method: PaymentMethod | null): string {
  if (method === 'CASH') return 'Tunai';
  if (method === 'QRIS') return 'QRIS';
  if (method === 'BCA_TRANSFER') return 'Transfer BCA';
  return 'Bayar saat pengambilan';
}

export interface BuildReceiptTextParams {
  orderCode: string;
  trackingCode?: string | null;
  customerName: string;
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
  cashReceived?: number;
  changeAmount?: number;
  estimateDateLabel: string;
  estimateTimeLabel: string;
  notes?: string;
}

/**
 * Menyusun teks nota ringkas dan rapi untuk disalin atau dikirim ke WhatsApp pelanggan.
 * Mematuhi aturan zero-emoji agar selaras dengan standar CS042-56.
 */
export function buildWhatsAppReceiptText(params: BuildReceiptTextParams): string {
  const lines: string[] = [
    '*JB LAUNDRY — Java Brothers*',
    `Nota: *#${params.orderCode}*`,
    ...(params.trackingCode ? [`Kode Lacak: *${params.trackingCode}*`] : []),
    `Pelanggan: ${params.customerName.trim() || '-'}`,
    '--------------------------------',
  ];

  if (params.serviceTab === 'KILOAN' && params.weightKg > 0) {
    lines.push(
      `- ${params.washModeLabel} (${params.packageLabel})`,
      `  ${formatWeightId(params.weightKg)} kg x ${formatRupiah(params.pricePerKg)} = ${formatRupiah(params.rawKiloanPrice)}`
    );
  }

  if (params.additionalFee && params.additionalFee > 0) {
    lines.push(`- Treatment Noda / Khusus = ${formatRupiah(params.additionalFee)}`);
  }

  for (const entry of params.selectedSatuan) {
    lines.push(
      `- ${entry.item.name}`,
      `  ${entry.quantity} x ${formatRupiah(entry.item.price)} = ${formatRupiah(entry.subtotal)}`
    );
  }

  if (params.customSatuanPrice && params.customSatuanPrice > 0) {
    lines.push(`- Item Satuan Lainnya (Manual) = ${formatRupiah(params.customSatuanPrice)}`);
  }

  for (const entry of params.selectedDryClean ?? []) {
    lines.push(
      `- Dry Clean · ${entry.item.name}`,
      `  ${entry.quantity} x ${formatRupiah(entry.item.price)} = ${formatRupiah(entry.subtotal)}`
    );
  }

  if (params.customDryCleanPrice && params.customDryCleanPrice > 0) {
    lines.push(`- Dry Clean Lainnya (Manual) = ${formatRupiah(params.customDryCleanPrice)}`);
  }

  if (params.roundingDelta !== 0) {
    lines.push(`Subtotal: ${formatRupiah(params.subtotalRaw)}`);
    lines.push(`Pembulatan: ${formatRupiah(params.roundingDelta)}`);
  }

  lines.push(`*Total Tagihan: ${formatRupiah(params.totalPrice)}*`);

  if (params.paymentStatus === 'PAID') {
    lines.push(`Status: *LUNAS* (${getPaymentMethodLabel(params.paymentMethod)})`);
    if (params.paymentMethod === 'CASH' && params.cashReceived && params.cashReceived > 0) {
      lines.push(`Diterima: ${formatRupiah(params.cashReceived)} · Kembalian: ${formatRupiah(params.changeAmount ?? 0)}`);
    }
  } else if ((params.amountPaid ?? 0) > 0) {
    const paid = params.amountPaid ?? 0;
    const due = params.amountDue ?? Math.max(0, params.totalPrice - paid);
    lines.push('Status: *BELUM LUNAS (DP / Cicilan)*');
    lines.push(`DP Dibayar: ${formatRupiah(paid)} (${getPaymentMethodLabel(params.paymentMethod)})`);
    lines.push(`Sisa Tagihan: *${formatRupiah(due)}*`);
  } else {
    lines.push('Status: *BELUM LUNAS* (Bayar saat pengambilan)');
  }

  lines.push(`Estimasi Selesai: ${params.estimateDateLabel}, ${params.estimateTimeLabel}`);

  if (params.notes?.trim()) {
    lines.push(`Catatan: ${params.notes.trim()}`);
  }

  lines.push('--------------------------------', 'Terima kasih telah mempercayakan cucian Anda di JB Laundry!');
  return lines.join('\n');
}
