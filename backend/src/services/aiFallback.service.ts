/**
 * Fallback Lokal untuk Integrasi AI & Data Science
 * Dipakai saat microservice FastAPI offline, timeout, atau mengembalikan format tidak valid.
 */

import { AdditionalService, ClothingType, LaundryType } from '@prisma/client';
import {
  ParseChatData,
  PredictChurnRequest,
  PredictChurnResponse,
  WebsiteChatFastApiResponse,
  WebsiteChatMessageInput,
  WhatsAppIntent,
} from '../types/aiDs.types';
import { extractOrderCodeFromText } from '../utils/orderCode';

const EMBEDDED_UUID_RE = /(?<![0-9a-fA-F])([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![0-9a-fA-F])/i;

/** Mengekstrak UUID order atau kode nota utuh dari pesan pelanggan untuk fallback lokal. */
export const extractOrderReferenceFromText = (rawText: string): string | null => {
  const uuidMatch = EMBEDDED_UUID_RE.exec(rawText);
  if (uuidMatch) {
    return uuidMatch[1].toLowerCase();
  }
  return extractOrderCodeFromText(rawText);
};

const LAUNDRY_KEYWORDS_RE =
  /laundry|londri|cuci|setrika|gosok|jemput|antar|pos|totebag|sprei|bed\s*cover|bedcover|sepatu|jas|kemeja|kaos|celana|handuk|kg|kilo|reguler|express|ekspres|kilat|nota|pesanan|order|komplain|keluhan|rusak|noda|harga|tarif/;

export const detectLocalIntent = (rawText: string): WhatsAppIntent => {
  const lower = rawText.toLowerCase();
  if (/komplain|keluh|rusak|luntur|hilang|kecewa|bau|sobek/.test(lower)) {
    return 'KELUHAN';
  }
  if (/status|sudah selesai|udah jadi|kapan selesai|jadi belum|lacak/.test(lower) || extractOrderReferenceFromText(rawText) !== null) {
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
    } else if (/cuci\s*(?:aja|saja)|tanpa\s*setrika/.test(lower)) {
      additionalService = 'LAINNYA';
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

export const buildChatFallback = (
  sessionId: string | null,
  messages: WebsiteChatMessageInput[]
): WebsiteChatFastApiResponse => {
  const lastText = messages[messages.length - 1]?.content ?? '';
  const intent = detectLocalIntent(lastText);

  let text =
    'Maaf, layanan asisten sedang sibuk. Anda tetap bisa mengisi Form Pick-Up di /pickup atau mengecek nota di /nota.';
  const blocks: Array<Record<string, unknown>> = [];
  let quickReplies = ['Buka Form Pick-Up', 'Daftar Tarif', 'Lacak Cucian'];
  let serverAction: WebsiteChatFastApiResponse['server_action'] = null;

  if (intent === 'TANYA_TARIF') {
    text =
      'Berikut daftar tarif resmi JB Laundry. Harga kiloan final dihitung setelah cucian ditimbang di outlet ya, Kak.';
    blocks.push({
      type: 'price_table',
      groups: [
        {
          items: [
            { label: 'Cuci Komplit Reguler', meta: '3 hari', price: 'Rp7.000/kg', highlighted: false },
            { label: 'Cuci Komplit Express', meta: '24 jam', price: 'Rp10.000/kg', highlighted: true },
            { label: 'Cuci Komplit Kilat', meta: '12 jam', price: 'Rp12.000/kg', highlighted: false },
            { label: 'Treatment Noda / Khusus', meta: 'Per nota', price: '+Rp10.000', highlighted: false },
          ],
        },
      ],
      footnote: 'Harga final setelah ditimbang di outlet.',
    });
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
      : 'Untuk mengecek status cucian, silakan buka halaman Nota Digital (/nota) atau masukkan kode nota Anda.';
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
        kb_source: 'local_fallback',
        is_fallback: true,
        processing_time_ms: 0,
      },
      quick_replies: quickReplies,
    },
    server_action: serverAction,
  };
};
