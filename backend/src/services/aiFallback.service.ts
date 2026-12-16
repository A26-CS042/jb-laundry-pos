/**
 * Fallback Lokal untuk Integrasi AI & Data Science
 * Dipakai saat microservice FastAPI offline, timeout, atau mengembalikan format tidak valid.
 */

import { AdditionalService, ClothingType, LaundryType, Service } from '@prisma/client';
import {
  ParseChatData,
  PredictChurnRequest,
  PredictChurnResponse,
  WebsiteChatFastApiResponse,
  WebsiteChatMessageInput,
  WhatsAppIntent,
} from '../types/aiDs.types';
import { extractTrackingCodeFromText } from '../utils/orderCode';
import { getActiveServices } from './tariff.service';

const EMBEDDED_UUID_RE = /(?<![0-9a-fA-F])([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![0-9a-fA-F])/i;

/** Mengekstrak UUID order atau kode lacak 8 karakter dari pesan pelanggan untuk lookup publik. */
export const extractOrderReferenceFromText = (rawText: string): string | null => {
  const uuidMatch = EMBEDDED_UUID_RE.exec(rawText);
  if (uuidMatch) {
    return uuidMatch[1].toLowerCase();
  }
  return extractTrackingCodeFromText(rawText);
};

const LAUNDRY_KEYWORDS_RE =
  /laundry|londri|cuci|setrika|gosok|jemput|antar|pos|totebag|sprei|bed\s*cover|bedcover|sepatu|jas|kemeja|kaos|celana|handuk|kg|kilo|reguler|express|ekspres|kilat|nota|pesanan|order|komplain|keluhan|rusak|noda|harga|tarif/;

export type ChatFallbackIntent = WhatsAppIntent | 'INFO_FAQ';

const FAQ_HOURS_RE = /jam\s*(?:buka|tutup|operasional|kerja)|buka\s*(?:jam|sampai|hari|tiap|setiap)|tutup\s*(?:jam|hari)/;
const FAQ_LOCATION_RE = /alamat|lokasi|dimana|di\s*mana|maps|google\s*map|outlet/;
const FAQ_PAYMENT_RE = /pembayaran|metode\s*bayar|bisa\s*bayar|cara\s*bayar|qris|transfer|\bbca\b|tunai|\bcash\b|\bdp\b/;
const GREETING_ONLY_RE =
  /^(?:halo+|hallo+|hai+|hi+|hei+|hey+|permisi|assalamu'?alaikum|selamat\s*(?:pagi|siang|sore|malam)|pagi+|siang+|sore+|malam+|tes+|test+)(?:\s+(?:kak|kakak|min|admin|mas|mbak|bang|bro|sis|jb|laundry|jb\s*laundry))?[\s!.,?]*$/i;

const isStatusTrackingQuery = (rawText: string, lower: string): boolean =>
  /status|sudah selesai|udah jadi|kapan selesai|jadi belum|lacak|kode\s*lacak|jbl-\d{8}-\d{3,6}/.test(lower) ||
  extractOrderReferenceFromText(rawText) !== null;

export const detectChatFallbackIntent = (rawText: string): ChatFallbackIntent => {
  const lower = rawText.toLowerCase();
  if (/komplain|keluh|rusak|luntur|hilang|kecewa|bau|sobek/.test(lower)) {
    return 'KELUHAN';
  }
  if (isStatusTrackingQuery(rawText, lower)) {
    return 'TANYA_STATUS';
  }
  if (
    FAQ_HOURS_RE.test(lower) ||
    FAQ_LOCATION_RE.test(lower) ||
    FAQ_PAYMENT_RE.test(lower) ||
    GREETING_ONLY_RE.test(rawText.trim())
  ) {
    return 'INFO_FAQ';
  }
  if (/harga|tarif|berapa|biaya|daftar layanan|bisa cuci/.test(lower)) {
    return 'TANYA_TARIF';
  }
  if (LAUNDRY_KEYWORDS_RE.test(lower)) {
    return 'PEMESANAN';
  }
  return 'OUT_OF_DOMAIN';
};

export const detectLocalIntent = (rawText: string): WhatsAppIntent => {
  const lower = rawText.toLowerCase();
  if (/komplain|keluh|rusak|luntur|hilang|kecewa|bau|sobek/.test(lower)) {
    return 'KELUHAN';
  }
  if (isStatusTrackingQuery(rawText, lower)) {
    return 'TANYA_STATUS';
  }
  if (/harga|tarif|berapa|biaya|daftar layanan|bisa cuci/.test(lower)) {
    return 'TANYA_TARIF';
  }
  if (LAUNDRY_KEYWORDS_RE.test(lower)) {
    return 'PEMESANAN';
  }
  return 'OUT_OF_DOMAIN';
};

export const parseLocally3D = (rawChatText: string): ParseChatData => {
  const lower = rawChatText.toLowerCase();
  const intent = detectLocalIntent(rawChatText);

  let laundryType: LaundryType | null = 'REGULER';
  let additionalService: AdditionalService | null = 'TIDAK_ADA';
  let serviceName: string | null = 'Cuci Komplit Reguler';

  if (intent !== 'PEMESANAN') {
    laundryType = null;
    additionalService = null;
    serviceName = null;
  } else if (/setrika\s*(?:aja|saja)|cuma\s*setrika|gosok\s*(?:aja|saja)/.test(lower)) {
    laundryType = 'KHUSUS';
    if (/kilat/.test(lower)) {
      additionalService = 'SETRIKA_KILAT';
      serviceName = 'Setrika Kilat';
    } else if (/express|ekspres|cepat/.test(lower)) {
      additionalService = 'SETRIKA_EXPRESS';
      serviceName = 'Setrika Express';
    } else {
      additionalService = 'SETRIKA';
      serviceName = 'Setrika';
    }
  } else {
    if (/kilat|12\s*jam/.test(lower)) {
      laundryType = 'KILAT';
      serviceName = 'Cuci Komplit Kilat';
    } else if (/express|ekspres|24\s*jam|cepat/.test(lower)) {
      laundryType = 'EXPRESS';
      serviceName = 'Cuci Komplit Express';
    }

    if (/treatment|noda/.test(lower)) {
      additionalService = 'TREATMENT';
      serviceName = `${serviceName} + Treatment`;
    } else if (/cuci\s*(?:aja|saja|kering|lipat)|tanpa\s*setrika/.test(lower)) {
      additionalService = 'LAINNYA';
      if (laundryType === 'REGULER') {
        serviceName = 'Cuci Kering / Cuci Saja';
      }
    }
  }

  const hasSatuan = /bed\s*cover|bedcover|sprei|selimut|gorden|jas|sepatu|tas|boneka/.test(lower);
  const weightMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilo)/);
  const estimatedWeight = weightMatch ? parseFloat(weightMatch[1].replace(',', '.')) : null;

  let clothingType: ClothingType | null = null;
  if (intent === 'PEMESANAN') {
    if (hasSatuan && estimatedWeight && estimatedWeight > 0) {
      clothingType = 'BIASA_SATUAN';
    } else if (hasSatuan && !estimatedWeight) {
      clothingType = 'SATUAN';
    } else {
      clothingType = 'BIASA';
    }
  }

  let fallbackNote = 'Dihasilkan oleh parser fallback lokal karena layanan AI sedang tidak merespons.';
  if (intent === 'TANYA_STATUS') fallbackNote = 'Pelanggan menanyakan status pengerjaan cucian.';
  else if (intent === 'TANYA_TARIF') fallbackNote = 'Pelanggan menanyakan informasi tarif atau jenis layanan.';
  else if (intent === 'KELUHAN') fallbackNote = 'Perhatian: Pesan terdeteksi sebagai keluhan/komplain pelanggan.';
  else if (intent === 'OUT_OF_DOMAIN') fallbackNote = 'Pesan terdeteksi di luar topik operasional laundry (Out-of-Domain).';

  return {
    intent,
    confidence: 0.65,
    entities: {
      customer_name: null,
      clothing_type: clothingType,
      laundry_type: laundryType,
      additional_service: additionalService,
      service_name: serviceName,
      estimated_weight_kg: estimatedWeight,
      pickup_address: null,
      needs_manual_review: true,
      notes: fallbackNote,
    },
  };
};

export const buildChurnFallback = (payload: PredictChurnRequest): PredictChurnResponse => {
  const isHigh = payload.recency_hari >= 30 || (payload.recency_hari >= 21 && payload.frequency <= 2);
  const isMedium = !isHigh && payload.recency_hari >= 14;

  if (isHigh) {
    return {
      status: 'fallback',
      is_churn: true,
      churn_probability: 0.8,
      risk_level: 'HIGH',
      recommended_action: 'Pelanggan sudah lama tidak berkunjung. Kirim sapaan atau info layanan jemput via WhatsApp.',
      is_fallback: true,
    };
  }
  if (isMedium) {
    return {
      status: 'fallback',
      is_churn: true,
      churn_probability: 0.55,
      risk_level: 'MEDIUM',
      recommended_action: 'Follow-up ringan atau tawarkan jadwal pick-up rutin minggu ini.',
      is_fallback: true,
    };
  }
  return {
    status: 'fallback',
    is_churn: false,
    churn_probability: 0.2,
    risk_level: 'LOW',
    recommended_action: 'Pelanggan tergolong aktif. Pertahankan kualitas cuci dan ketepatan estimasi.',
    is_fallback: true,
  };
};

const buildFaqReply = (rawText: string): string => {
  const lower = rawText.toLowerCase();
  const details: string[] = [];

  if (FAQ_HOURS_RE.test(lower)) {
    details.push('JB Laundry buka setiap hari pukul 07.00–21.00 WIB (termasuk akhir pekan).');
  }
  if (FAQ_LOCATION_RE.test(lower)) {
    details.push(
      'Outlet JB Laundry melayani antar-jemput maupun drop-off langsung; silakan isi Form Pick-Up atau hubungi admin untuk titik jemput terdekat.'
    );
  }
  if (FAQ_PAYMENT_RE.test(lower)) {
    details.push(
      'Kami menerima pembayaran Tunai (Cash), QRIS, dan Transfer BCA. Pembayaran bisa dilakukan saat penyerahan cucian atau saat pesanan selesai/diambil.'
    );
  }

  if (details.length > 0) {
    return details.join(' ');
  }

  return 'Halo, Kak! Selamat datang di JB Laundry. Saya bisa bantu cek daftar tarif layanan, ajukan jemput cucian lewat Form Pick-Up, atau lacak status nota Anda.';
};

interface FallbackPriceItem {
  label: string;
  meta: string;
  price: string;
  highlighted: boolean;
}

interface FallbackPriceGroup {
  items: FallbackPriceItem[];
}

export const STATIC_FALLBACK_PRICE_GROUPS: {
  kiloan: FallbackPriceGroup;
  setrika: FallbackPriceGroup;
  satuan: FallbackPriceGroup;
} = {
  kiloan: {
    items: [
      { label: 'Cuci Komplit Reguler', meta: '3 hari', price: 'Rp7.000/kg', highlighted: false },
      { label: 'Cuci Komplit Express', meta: '24 jam', price: 'Rp10.000/kg', highlighted: true },
      { label: 'Cuci Komplit Kilat', meta: '12 jam', price: 'Rp12.000/kg', highlighted: false },
      { label: 'Cuci Kering / Cuci Saja (Tanpa Setrika)', meta: '2 hari', price: 'Rp5.000/kg', highlighted: false },
      { label: 'Treatment Noda / Khusus', meta: 'Per nota', price: '+Rp10.000', highlighted: false },
    ],
  },
  setrika: {
    items: [
      { label: 'Setrika', meta: 'Per kg', price: 'Rp6.000/kg', highlighted: false },
      { label: 'Setrika Express', meta: '24 jam', price: 'Rp8.000/kg', highlighted: true },
      { label: 'Setrika Kilat', meta: '12 jam', price: 'Rp10.000/kg', highlighted: false },
      { label: 'Treatment Noda / Khusus', meta: 'Per nota', price: '+Rp10.000', highlighted: false },
    ],
  },
  satuan: {
    items: [
      { label: 'Bed Cover / Selimut', meta: 'Per pcs', price: 'Mulai Rp25.000', highlighted: false },
      { label: 'Sprei', meta: 'Per pcs', price: 'Mulai Rp15.000', highlighted: false },
      { label: 'Jas / Blazer / Gaun', meta: 'Per pcs', price: 'Mulai Rp25.000', highlighted: false },
      { label: 'Dry Clean', meta: 'Per item', price: '+Rp14.000/item', highlighted: true },
    ],
  },
};

const formatDurationMeta = (hours: number | null | undefined, pricingUnit: Service['pricing_unit']): string => {
  if (pricingUnit === 'PER_ORDER') return 'Per nota';
  if (!hours || hours <= 0) return 'Per kg';
  if (hours >= 48 && hours % 24 === 0) return `${hours / 24} hari`;
  return `${hours} jam`;
};

const formatTariffPriceLabel = (price: number, pricingUnit: Service['pricing_unit']): string => {
  const formatted = `Rp${price.toLocaleString('id-ID')}`;
  return pricingUnit === 'PER_ORDER' ? `+${formatted}` : `${formatted}/kg`;
};

const buildDynamicPriceGroups = (services: Service[]): {
  kiloan: FallbackPriceGroup;
  setrika: FallbackPriceGroup;
  satuan: FallbackPriceGroup;
} | null => {
  // Filter price > 0 agar item nol struktural (KHUSUS / TIDAK_ADA) tidak muncul Rp0 di tabel harga.
  const paid = services.filter((s) => s.is_active && s.price > 0);
  if (paid.length === 0) return null;

  const toItem = (s: Service): FallbackPriceItem => ({
    label: s.name,
    meta: formatDurationMeta(s.default_duration_hours, s.pricing_unit),
    price: formatTariffPriceLabel(s.price, s.pricing_unit),
    highlighted: s.code === 'EXPRESS' || s.code === 'SETRIKA_EXPRESS',
  });

  const laundry = paid.filter((s) => s.dimension === 'LAUNDRY_TYPE').map(toItem);
  const washOnly = paid.filter((s) => s.dimension === 'ADDITIONAL_SERVICE' && s.code === 'LAINNYA').map(toItem);
  const treatment = paid.filter((s) => s.dimension === 'ADDITIONAL_SERVICE' && s.code === 'TREATMENT').map(toItem);
  const setrika = paid
    .filter((s) => s.dimension === 'ADDITIONAL_SERVICE' && s.code.startsWith('SETRIKA'))
    .map(toItem);

  return {
    kiloan: { items: [...laundry, ...washOnly, ...treatment] },
    setrika: { items: [...setrika, ...treatment] },
    satuan: STATIC_FALLBACK_PRICE_GROUPS.satuan,
  };
};

const buildTariffFallback = async (
  rawText: string,
  loadServices: () => Promise<Service[]>
): Promise<{ text: string; block: Record<string, unknown>; kbSource: 'db_dynamic_fallback' | 'local_static_fallback' }> => {
  let priceGroups = STATIC_FALLBACK_PRICE_GROUPS;
  let kbSource: 'db_dynamic_fallback' | 'local_static_fallback' = 'local_static_fallback';

  try {
    const dbServices = await loadServices();
    const dynamic = buildDynamicPriceGroups(dbServices);
    if (dynamic) {
      priceGroups = dynamic;
      kbSource = 'db_dynamic_fallback';
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[WARN] [AI Chat Fallback] Gagal memuat tarif DB; memakai tarif statis: ${msg}`);
  }

  const lower = rawText.toLowerCase();
  const asksSetrika = /setrika|gosok|treatment|noda/.test(lower);
  const asksSatuan = /satuan|dry\s*clean|bed\s*cover|bedcover|sprei|selimut|gorden|jas|blazer|sepatu|tas|boneka/.test(lower);
  const asksKiloan = /kilo|kg|reguler|express|ekspres|kilat|komplit|cuci\s*(?:saja|aja|kering|lipat)/.test(lower);

  const groups: FallbackPriceGroup[] = [];
  let text =
    'Berikut daftar tarif resmi JB Laundry. Harga kiloan final dihitung setelah cucian ditimbang di outlet ya, Kak.';
  let footnote = 'Harga final setelah ditimbang di outlet.';

  if (asksSetrika && !asksSatuan && !asksKiloan) {
    if (priceGroups.setrika.items.length > 0) groups.push(priceGroups.setrika);
    text = 'Berikut tarif layanan setrika (tanpa cuci) & treatment noda di JB Laundry ya, Kak.';
    footnote = 'Khusus layanan setrika (non-cuci) & penanganan noda membandel.';
  } else if (asksSatuan && !asksKiloan && !asksSetrika) {
    groups.push(priceGroups.satuan);
    text = 'Berikut estimasi tarif layanan satuan & dry clean di JB Laundry ya, Kak.';
    footnote = 'Tarif satuan menyesuaikan ukuran & bahan. Dry Clean tersedia +Rp14.000/item.';
  } else {
    if ((asksKiloan || !asksSatuan) && priceGroups.kiloan.items.length > 0) {
      groups.push(priceGroups.kiloan);
    }
    if (asksSetrika && priceGroups.setrika.items.length > 0) {
      groups.push(priceGroups.setrika);
    }
    if (asksSatuan) {
      groups.push(priceGroups.satuan);
    }
    if (groups.length === 0) {
      groups.push(priceGroups.kiloan.items.length > 0 ? priceGroups.kiloan : priceGroups.satuan);
    }
  }

  return {
    text,
    block: {
      type: 'price_table',
      groups,
      footnote,
    },
    kbSource,
  };
};

export const buildChatFallback = async (
  sessionId: string | null,
  messages: WebsiteChatMessageInput[],
  loadServices: () => Promise<Service[]> = getActiveServices
): Promise<WebsiteChatFastApiResponse> => {
  const lastText = messages[messages.length - 1]?.content ?? '';
  const intent = detectChatFallbackIntent(lastText);

  let text =
    'Maaf, layanan asisten sedang sibuk. Anda tetap bisa mengisi Form Pick-Up di /pickup atau mengecek nota di /nota.';
  const blocks: Array<Record<string, unknown>> = [];
  let quickReplies = ['Buka Form Pick-Up', 'Daftar Tarif', 'Lacak Cucian'];
  let serverAction: WebsiteChatFastApiResponse['server_action'] = null;
  let kbSource = 'local_static_fallback';

  if (intent === 'INFO_FAQ') {
    text = buildFaqReply(lastText);
    quickReplies = ['Daftar Tarif', 'Buka Form Pick-Up', 'Lacak Cucian'];
  } else if (intent === 'TANYA_TARIF') {
    const tariff = await buildTariffFallback(lastText, loadServices);
    text = tariff.text;
    blocks.push(tariff.block);
    kbSource = tariff.kbSource;
    quickReplies = ['Mau pesan pick-up', 'Lacak cucian'];
  } else if (intent === 'PEMESANAN') {
    text = 'Siap, Kak! Supaya kasir bisa langsung jemput dan menimbang cucian, silakan isi Form Pick-Up berikut ya.';
    blocks.push({
      type: 'action_card',
      variant: 'pickup_form',
      title: 'Isi Form Pick-Up & Checklist Cucian',
      description: 'Catat nama, nomor WhatsApp, jenis totebag, dan jumlah potong pakaian sebelum dijemput.',
      cta_label: 'Buka Form Pick-Up',
      action: 'OPEN_PICKUP_FORM',
      prefill: null,
    });
    quickReplies = ['Tanya daftar tarif', 'Lacak cucian'];
  } else if (intent === 'TANYA_STATUS') {
    const orderRef = extractOrderReferenceFromText(lastText);
    text = orderRef
      ? 'Layanan asisten AI sedang sibuk. Berikut hasil pengecekan status pesanan berdasarkan referensi yang Anda kirim.'
      : 'Untuk mengecek status cucian secara aman, silakan masukkan Kode Lacak 8 karakter dari nota/WhatsApp Anda (contoh: JBL7K9M2) atau tautan Nota Digital Anda.';
    serverAction = orderRef ? { type: 'LOOKUP_ORDER', order_id: orderRef } : { type: 'LOOKUP_ORDER' };
    quickReplies = ['Buka Form Pick-Up', 'Daftar Tarif'];
  } else if (intent === 'KELUHAN') {
    text =
      'Mohon maaf atas ketidaknyamanannya, Kak. Keluhan Anda sudah dicatat dan dapat langsung diteruskan ke pemilik JB Laundry.';
    blocks.push({
      type: 'complaint_card',
      title: 'Laporan Keluhan Diterima',
      description: 'Keluhan Kakak akan segera ditindaklanjuti oleh pemilik JB Laundry.',
      status_label: 'Diteruskan ke Pemilik Usaha',
      cta_whatsapp: true,
    });
    serverAction = { type: 'CREATE_COMPLAINT', complaint_summary: lastText.slice(0, 250) };
    quickReplies = ['Daftar Tarif', 'Buka Form Pick-Up'];
  } else {
    text =
      'Maaf, saya hanya dapat membantu informasi layanan, tarif, pemesanan pick-up, status cucian, dan keluhan di JB Laundry ya, Kak.';
    quickReplies = ['Daftar Tarif', 'Buka Form Pick-Up', 'Lacak Cucian'];
  }

  return {
    status: 'fallback',
    session_id: sessionId,
    message: {
      role: 'assistant',
      text,
      blocks,
      meta: {
        routing_zone: 'fallback_local',
        classifier_top_intent: intent,
        classifier_confidence: 0.65,
        classifier_margin: 0,
        classifier_entropy: 0,
        resolved_intents: [intent],
        source_label: 'Fallback Lokal Express',
        rag_used: false,
        retrieved_doc_ids: [],
        kb_source: kbSource,
        is_fallback: true,
        processing_time_ms: 0,
      },
      quick_replies: quickReplies,
    },
    server_action: serverAction,
  };
};
