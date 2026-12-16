import { AiIntentType, OrderRecord } from '../types/pos';
import { formatRupiah } from './format';

export interface ExtractedOrderRef {
  raw: string;
  normalized: string;
  kind: 'ORDER_CODE' | 'TRACKING_CODE' | 'UUID';
}

const ORDER_CODE_EMBEDDED_RE =
  /(?<![A-Za-z0-9_#])#?[ \t]*JBL(?:[ \t]*-[ \t]*|[ \t]+)(\d{8})(?:[ \t]*-[ \t]*|[ \t]+)(\d{3,6})(?![A-Za-z0-9_%])/i;

const UUID_EMBEDDED_RE =
  /(?<![0-9a-fA-F])([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![0-9a-fA-F])/i;

const TRACKING_CODE_EMBEDDED_RE =
  /(?<![A-Za-z0-9_#])#?JBL(?:[ \t-])?([23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5})(?![A-Za-z0-9_%-])/i;

const COMPLAINT_SIGNAL_RE =
  /\b(komplain|keluh(?:an)?|rusak|luntur|hilang|kecewa|bau(?:\s*apek)?|sobek|robek|cacat|tertinggal|ketuker|tertukar|salah\s*(?:antar|kirim|baju|nota|hitung))\b/i;

const EXPLICIT_STATUS_PHRASE_RE =
  /\b(status(?:\s+(?:nota|pesanan|cucian|laundry|order))?|cek\s*(?:nota|status|pesanan|cucian|laundry|order)|lacak(?:\s+(?:nota|pesanan|cucian|order))?|kode\s*lacak|sudah\s*(?:selesai|jadi|bisa\s*diambil)|udah\s*(?:selesai|jadi|bisa\s*diambil)|jadi\s*belum|selesai\s*belum|kapan\s*(?:selesai|jadi)|sampai\s*mana|gimana\s*(?:pesanan|cucian|nota))\b/i;

const NEW_ORDER_SIGNAL_RE =
  /\b(jemput|pesan\s+baru|order\s*baru|mau\s*(?:cuci|laundry|pesan)|titip\s*cuci|\d+\s*(?:kg|kilo))\b/i;

const BACKEND_STATUS_LABELS: Record<string, string> = {
  RECEIVED: 'Diterima di Outlet',
  PROCESSING: 'Sedang Diproses',
  READY: 'Siap Diambil / Diantar',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
};

/**
 * Mengekstrak kode nota (`JBL-YYYYMMDD-NNN`), UUID, atau kode lacak 8 karakter (`JBLXXXXX`)
 * dari teks chat pelanggan.
 */
export function extractOrderReferenceFromChat(rawText: string): ExtractedOrderRef | null {
  const orderCodeMatch = ORDER_CODE_EMBEDDED_RE.exec(rawText);
  if (orderCodeMatch) {
    return {
      raw: orderCodeMatch[0],
      normalized: `JBL-${orderCodeMatch[1]}-${orderCodeMatch[2]}`,
      kind: 'ORDER_CODE',
    };
  }

  const uuidMatch = UUID_EMBEDDED_RE.exec(rawText);
  if (uuidMatch) {
    return {
      raw: uuidMatch[0],
      normalized: uuidMatch[1].toLowerCase(),
      kind: 'UUID',
    };
  }

  const trackingCodeMatch = TRACKING_CODE_EMBEDDED_RE.exec(rawText);
  if (trackingCodeMatch) {
    return {
      raw: trackingCodeMatch[0],
      normalized: `JBL${trackingCodeMatch[1].toUpperCase()}`,
      kind: 'TRACKING_CODE',
    };
  }

  return null;
}

/**
 * Mendeteksi kata kunci keluhan nyata agar pengecekan nota tidak salah dianggap keluhan,
 * namun keluhan asli yang menyertakan kode nota tetap diarahkan ke KELUHAN.
 */
export function hasComplaintSignal(rawText: string): boolean {
  return COMPLAINT_SIGNAL_RE.test(rawText);
}

/**
 * Mengembalikan true jika pesan memuat kode nota/kode lacak atau frasa cek status cucian.
 */
export function isExplicitStatusCheckChat(rawText: string): boolean {
  if (extractOrderReferenceFromChat(rawText) !== null) {
    return true;
  }
  return EXPLICIT_STATUS_PHRASE_RE.test(rawText);
}

/**
 * Guardrail frontend untuk mengoreksi hasil model saat pesan jelas meminta cek status nota
 * tanpa keluhan, tetapi model mengembalikan intent lain dengan confidence rendah atau salah klasifikasi kode OOV.
 */
export function shouldOverrideIntentToStatusCheck(
  rawText: string,
  modelIntent: AiIntentType,
  modelConfidencePercent: number
): boolean {
  if (modelIntent === 'TANYA_STATUS') return false;
  if (!isExplicitStatusCheckChat(rawText)) return false;
  if (hasComplaintSignal(rawText)) return false;

  if (modelConfidencePercent < 75) {
    return true;
  }

  if (extractOrderReferenceFromChat(rawText) !== null && !NEW_ORDER_SIGNAL_RE.test(rawText)) {
    return true;
  }

  return false;
}

/**
 * Menyusun draf balasan status nota berbahasa Indonesia yang jelas, bebas emoji, dan tanpa em dash.
 */
export function buildOrderStatusReply(params: {
  customerName: string;
  orderRef: string | null;
  matchedOrder: OrderRecord | null;
}): string {
  const { customerName, orderRef, matchedOrder } = params;
  const cleanName = customerName.trim();
  const greetingName = cleanName && cleanName !== 'Pelanggan WA' ? ` ${cleanName}` : '';

  if (matchedOrder) {
    const statusKey = (matchedOrder.backendStatus || matchedOrder.status || '').toUpperCase();
    const statusLabel = BACKEND_STATUS_LABELS[statusKey] || 'Sedang Diproses';
    const remainingDue = matchedOrder.amountDue ?? Math.max(0, matchedOrder.totalPrice - (matchedOrder.amountPaid ?? 0));
    const paymentLabel =
      matchedOrder.paymentStatus === 'PAID' || remainingDue <= 0
        ? 'Lunas'
        : `Belum Lunas (Sisa ${formatRupiah(remainingDue)})`;

    const lines: string[] = [
      `Halo Kak${greetingName}, berikut status pesanan cucian Kakak:`,
      `- Kode Nota: ${matchedOrder.orderCode}${matchedOrder.trackingCode ? ` (Kode Lacak: ${matchedOrder.trackingCode})` : ''}`,
      `- Status Cucian: ${statusLabel}`,
      `- Pembayaran: ${paymentLabel}`,
      `- Total Tagihan: ${formatRupiah(matchedOrder.totalPrice)}`,
    ];

    if (statusKey !== 'COMPLETED' && statusKey !== 'CANCELLED' && matchedOrder.estimateDateLabel) {
      const estTime = matchedOrder.estimateTimeLabel ? `, pukul ${matchedOrder.estimateTimeLabel}` : '';
      lines.push(`- Perkiraan Selesai: ${matchedOrder.estimateDateLabel}${estTime}`);
    }

    lines.push('', 'Jika ada yang ingin ditanyakan atau ingin diantar, silakan kabari kami ya Kak.');
    return lines.join('\n');
  }

  if (orderRef) {
    return (
      `Halo Kak${greetingName}, kami sudah mengecek kode ${orderRef} di sistem kasir namun datanya belum ditemukan. ` +
      'Mohon pastikan kembali kode nota atau kode lacak 8 karakter pada struk yang Kakak terima ya Kak.'
    );
  }

  return (
    `Halo Kak${greetingName}, kasir siap membantu mengecek status cucian Kakak. ` +
    'Boleh kirimkan kode nota atau kode lacak 8 karakter agar bisa langsung kami periksa?'
  );
}
