import {
  AiIntentType,
  ChatMetaIntent,
  ChatPrefillData,
  ChatPriceRow,
  ChatQuickChipItem,
  ChatRichBlock,
  ChatWidgetMessage,
  OrderRecord,
  TariffCatalog,
  UiOrderStatus,
} from '../types/pos';
import {
  BackendChatActionPrefill,
  BackendChatUiBlock,
  BackendChatUiResponse,
} from '../services/posApi';
import {
  OUTLET_ADDRESS,
  OUTLET_HOURS,
  OUTLET_NAME,
  OUTLET_OWNER_NAME,
  OUTLET_WA_PHONE,
} from '../config/outlet';
import { formatIndonesianDateInfo, formatRupiah, formatWeightId, toWhatsAppLink } from './format';
import { DEFAULT_TARIFF_CATALOG, SATUAN_CATALOG } from './pricing';

export { OUTLET_WA_PHONE };

export const DEFAULT_QUICK_CHIPS: ChatQuickChipItem[] = [
  {
    id: 'chip-tanya-harga',
    label: 'Tanya Harga',
    prompt: 'Pak, tarif cuci per kilo dan satuan berapa?',
    variant: 'default',
    action: 'SEND_PROMPT',
  },
  {
    id: 'chip-form-pickup',
    label: 'Form Pick-Up',
    prompt: 'Saya mau pesan laundry pick-up',
    variant: 'default',
    action: 'SEND_PROMPT',
  },
  {
    id: 'chip-lacak-cucian',
    label: 'Lacak Status (Kode Lacak)',
    prompt: 'Saya mau cek status cucian, bagaimana format kode lacaknya?',
    variant: 'default',
    action: 'SEND_PROMPT',
  },
  {
    id: 'chip-lapor-keluhan',
    label: 'Lapor Keluhan',
    prompt: 'Saya mau lapor keluhan cucian',
    variant: 'default',
    action: 'SEND_PROMPT',
  },
];

export function formatChatClock(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}.${mm}`;
}

export function createWelcomeMessage(date: Date = new Date()): ChatWidgetMessage {
  return {
    id: `bot-welcome-${date.getTime()}`,
    role: 'bot',
    state: 'text',
    text: 'Halo Kak! Saya Asisten JB Laundry. Mau cek harga, jadwalkan pick-up, atau lacak cucian? Untuk cek status, cukup ketik kode lacak 8 karakter Anda (contoh: JBL7K9M2).',
    timeLabel: formatChatClock(date),
  };
}

function getReadableOrderStatus(status: UiOrderStatus): string {
  if (status === 'RECEIVED') return 'Diterima';
  if (status === 'WASHING') return 'Sedang Dicuci';
  if (status === 'IRONING') return 'Sedang Disetrika';
  if (status === 'READY_PICKUP') return 'Siap Diambil';
  if (status === 'READY_DELIVERY') return 'Siap Diantar';
  if (status === 'CANCELLED') return 'Dibatalkan';
  return 'Selesai';
}

function getReadableBackendOrderStatus(rawStatus: string): string {
  const upper = (rawStatus || '').toUpperCase();
  if (upper === 'RECEIVED') return 'Diterima';
  if (upper === 'PROCESSING') return 'Sedang Dicuci';
  if (upper === 'READY') return 'Siap Diambil / Diantar';
  if (upper === 'COMPLETED') return 'Selesai';
  if (upper === 'CANCELLED') return 'Dibatalkan';
  return rawStatus || 'Diterima';
}

function resolveLocationFromAddress(address?: string | null): {
  locationType?: ChatPrefillData['locationType'];
  locationLabel?: string;
  pickupAddress?: string;
} {
  const cleaned = address?.trim();
  if (!cleaned) return {};
  if (/pos|wisma\s*sani|titip\s*pos/i.test(cleaned)) {
    return {
      locationType: 'POS_WISMA_SANI',
      locationLabel: 'Pos Wisma Sani',
      pickupAddress: cleaned,
    };
  }
  if (/outlet/i.test(cleaned)) {
    return {
      locationType: 'OUTLET',
      locationLabel: 'Antar ke Outlet',
      pickupAddress: cleaned,
    };
  }
  return {
    locationType: 'RUMAH',
    locationLabel: cleaned,
    pickupAddress: cleaned,
  };
}

export function mapServerUiBlockToRichBlock(
  block: BackendChatUiBlock | null | undefined,
  rawUserText: string
): ChatRichBlock | undefined {
  if (!block || typeof block !== 'object') return undefined;

  if (block.type === 'price_table') {
    const groups = Array.isArray(block.groups) ? block.groups : [];
    const rows: ChatPriceRow[] = [];

    groups.forEach((group, groupIdx) => {
      const items = Array.isArray(group?.items) ? group.items : [];
      let addedInGroup = 0;

      for (const item of items) {
        const rawLabel = typeof item?.label === 'string' ? item.label.trim() : '';
        const rawPrice = typeof item?.price === 'string' ? item.price.trim() : '';
        if (!rawLabel || !rawPrice) continue;

        const rawMeta = typeof item?.meta === 'string' ? item.meta.trim() : '';
        const isMetaRedundant =
          !rawMeta ||
          /^per\s+(?:pcs|pasang|psg|meter|m|kg)$/i.test(rawMeta) ||
          rawPrice.toLowerCase().includes(rawMeta.toLowerCase()) ||
          rawLabel.toLowerCase().includes(rawMeta.toLowerCase());

        rows.push({
          label: isMetaRedundant ? rawLabel : `${rawLabel} · ${rawMeta}`,
          price: rawPrice,
          highlighted: Boolean(item?.highlighted),
          dividerBefore: groupIdx > 0 && addedInGroup === 0 && rows.length > 0,
        });
        addedInGroup += 1;
      }
    });

    if (rows.length === 0) return undefined;
    const footnote =
      typeof block.footnote === 'string' && block.footnote.trim()
        ? block.footnote.trim()
        : 'Harga final setelah ditimbang di outlet.';

    return {
      kind: 'price_table',
      mode: 'kiloan',
      rows,
      footnote,
    };
  }

  if (block.type === 'action_card') {
    const variant = typeof block.variant === 'string' ? block.variant : '';
    const action = typeof block.action === 'string' ? block.action : '';

    if (variant === 'whatsapp_handoff' || action === 'OPEN_WHATSAPP') {
      const waUrl =
        typeof block.wa_url === 'string' && block.wa_url.trim()
          ? block.wa_url.trim()
          : toWhatsAppLink(
              OUTLET_WA_PHONE,
              'Halo Pak Mujahidin / Admin JB Laundry, saya ingin bertanya langsung melalui WhatsApp.'
            );
      return {
        kind: 'action_card',
        variant: 'whatsapp_handoff',
        title:
          typeof block.title === 'string' && block.title.trim()
            ? block.title.trim()
            : 'Hubungi Admin JB Laundry',
        description:
          typeof block.description === 'string' && block.description.trim()
            ? block.description.trim()
            : 'Lanjutkan percakapan langsung dengan admin lewat WhatsApp.',
        ctaLabel:
          typeof block.cta_label === 'string' && block.cta_label.trim()
            ? block.cta_label.trim()
            : 'Chat via WhatsApp',
        waUrl,
      };
    }

    const rawPrefill =
      block.prefill && typeof block.prefill === 'object'
        ? (block.prefill as BackendChatActionPrefill)
        : null;
    const location = resolveLocationFromAddress(rawPrefill?.pickup_address);
    const customerName =
      typeof rawPrefill?.customer_name === 'string' && rawPrefill.customer_name.trim()
        ? rawPrefill.customer_name.trim()
        : undefined;

    let speedLabel: string | undefined;
    if (rawPrefill?.laundry_type === 'KILAT') speedLabel = 'Kilat · 12 jam';
    else if (rawPrefill?.laundry_type === 'EXPRESS') speedLabel = 'Express · 24 jam';
    else if (rawPrefill?.laundry_type === 'REGULER') speedLabel = 'Reguler · 3 hari';
    else if (rawPrefill?.additional_service === 'SETRIKA_KILAT') speedLabel = 'Setrika Kilat';
    else if (rawPrefill?.additional_service === 'SETRIKA_EXPRESS') speedLabel = 'Setrika Express';
    else if (rawPrefill?.additional_service === 'SETRIKA') speedLabel = 'Setrika Reguler';

    const tags: string[] = [];
    if (location.locationLabel) tags.push(location.locationLabel);
    if (speedLabel) tags.push(speedLabel);
    if (
      typeof rawPrefill?.estimated_weight_kg === 'number' &&
      rawPrefill.estimated_weight_kg > 0
    ) {
      tags.push(`${formatWeightId(rawPrefill.estimated_weight_kg)} kg`);
    }
    if (rawPrefill?.additional_service === 'TREATMENT') {
      tags.push('Treatment Noda');
    }

    const noteParts: string[] = [];
    if (speedLabel) noteParts.push(`Paket: ${speedLabel}`);
    if (typeof rawPrefill?.notes === 'string' && rawPrefill.notes.trim()) {
      noteParts.push(rawPrefill.notes.trim());
    }
    const noteText = noteParts.length > 0 ? noteParts.join(' · ') : undefined;

    const hasPrefillData =
      tags.length > 0 || Boolean(customerName) || Boolean(location.pickupAddress) || Boolean(noteText);
    const prefill: ChatPrefillData | undefined = hasPrefillData
      ? {
          customerName,
          pickupAddress: location.pickupAddress,
          locationType: location.locationType,
          locationLabel: location.locationLabel,
          speedLabel,
          note: noteText,
          tags,
        }
      : undefined;

    const hasPrefillTags = tags.length > 0;
    return {
      kind: 'action_card',
      variant: hasPrefillTags ? 'pickup_prefilled' : 'pickup_form',
      title:
        typeof block.title === 'string' && block.title.trim()
          ? block.title.trim()
          : 'Isi Form Pick-Up & Checklist Cucian',
      description:
        typeof block.description === 'string' && block.description.trim()
          ? block.description.trim()
          : 'Biar jumlah baju & jenis totebag tercatat rapi sebelum dijemput.',
      ctaLabel:
        typeof block.cta_label === 'string' && block.cta_label.trim()
          ? block.cta_label.trim()
          : hasPrefillTags
          ? 'Lanjut Form Pick-Up'
          : 'Buka Form Pick-Up',
      prefill,
    };
  }

  if (block.type === 'complaint_card') {
    const orderRef =
      typeof block.order_id === 'string' && block.order_id.trim()
        ? block.order_id.trim()
        : null;
    const ticketCode = orderRef
      ? `#KLP-${orderRef.slice(0, 6).toUpperCase()}`
      : '#KLP-BARU';
    const summary =
      typeof block.description === 'string' && block.description.trim()
        ? block.description.trim()
        : rawUserText;
    const waUrl =
      typeof block.wa_url === 'string' && block.wa_url.trim()
        ? block.wa_url.trim()
        : toWhatsAppLink(
            OUTLET_WA_PHONE,
            `Halo Admin JB Laundry, saya ingin menindaklanjuti tiket keluhan ${ticketCode}: ${summary}`
          );

    return {
      kind: 'complaint_ticket',
      ticketCode,
      summary,
      waUrl,
    };
  }

  return undefined;
}

export function buildRichBlockFromServerAction(
  apiResponse: BackendChatUiResponse,
  rawUserText: string
): {
  richBlock?: ChatRichBlock;
  overrideReply?: string;
  complaintToLog?: { ticketCode: string; summary: string };
} {
  const action = apiResponse.server_action_result;
  if (!action) return {};

  const waUrl = toWhatsAppLink(
    OUTLET_WA_PHONE,
    `Halo Admin JB Laundry, saya ingin menanyakan pesanan terkait: "${rawUserText}"`
  );

  if (action.type === 'LOOKUP_ORDER') {
    if (!action.found || action.orders.length === 0) {
      if (action.reason === 'ORDER_REFERENCE_REQUIRED') {
        return {
          overrideReply:
            'Demi keamanan privasi pelanggan, cek status publik memerlukan kode lacak 8 karakter (contoh: JBL7K9M2). Silakan ketik kode lacak Anda ya Kak.',
        };
      }
      if (action.reason === 'INVALID_ORDER_REFERENCE') {
        return {
          overrideReply:
            'Format kode lacak belum sesuai. Silakan ketik kode lacak 8 karakter dengan format JBLXXXXX (contoh: JBL7K9M2) ya Kak.',
          richBlock: {
            kind: 'order_status',
            variant: 'not_found',
            noteText:
              'Format kode lacak tidak dikenali. Ketik kode lacak 8 karakter seperti JBL7K9M2.',
            waUrl,
          },
        };
      }
      if (action.reason === 'LOOKUP_UNAVAILABLE') {
        return {
          overrideReply:
            'Maaf Kak, sistem pengecekan status sedang mengalami gangguan sementara. Silakan coba lagi beberapa saat lagi atau hubungi admin via WhatsApp.',
          richBlock: {
            kind: 'order_status',
            variant: 'not_found',
            noteText:
              'Pengecekan status sedang mengalami gangguan sementara. Silakan coba lagi atau hubungi admin via WhatsApp.',
            waUrl,
          },
        };
      }
      return {
        overrideReply:
          'Maaf Kak, pesanan dengan kode lacak tersebut belum ditemukan. Pastikan kode lacak 8 karakter sesuai format JBLXXXXX (contoh: JBL7K9M2) atau hubungi admin via WhatsApp.',
        richBlock: {
          kind: 'order_status',
          variant: 'not_found',
          noteText:
            'Pastikan kode lacak sesuai format 8 karakter (contoh: JBL7K9M2). Demi keamanan, cek status publik hanya melayani pencarian dengan kode lacak.',
          waUrl,
        },
      };
    }

    const item = action.orders[0];
    const upperStatus = (item.order_status || '').toUpperCase();
    const variant: Extract<ChatRichBlock, { kind: 'order_status' }>['variant'] =
      upperStatus === 'CANCELLED'
        ? 'cancelled'
        : upperStatus === 'READY' || upperStatus === 'COMPLETED'
        ? 'ready'
        : 'in_progress';
    const createdInfo = item.created_at ? formatIndonesianDateInfo(new Date(item.created_at)) : null;
    const payLabel = item.payment_status === 'PAID' ? 'Lunas' : 'Belum Lunas';

    return {
      richBlock: {
        kind: 'order_status',
        variant,
        orderId: item.id,
        orderCode: `#${item.order_code}`,
        trackingCode: item.tracking_code ?? undefined,
        statusLabel: getReadableBackendOrderStatus(item.order_status),
        serviceText: item.customer_name ? `Atas nama ${item.customer_name}` : undefined,
        timeLabelKey: 'Masuk',
        timeText: createdInfo
          ? `${createdInfo.shortDate} · ${createdInfo.timeWib}`
          : undefined,
        paymentLabelKey: 'Pembayaran',
        paymentText:
          typeof item.total_price === 'number'
            ? `${formatRupiah(item.total_price)} · ${payLabel}`
            : payLabel,
        noteText: !item.id
          ? 'Informasi pribadi disamarkan demi keamanan. Gunakan tautan nota resmi dari WhatsApp untuk rincian lengkap.'
          : undefined,
      },
    };
  }

  if (action.type === 'CREATE_COMPLAINT') {
    const ticketCode = action.log_id
      ? `#KLP-${action.log_id.slice(0, 6).toUpperCase()}`
      : '#KLP-BARU';
    const summary = action.complaint_summary || rawUserText;
    return {
      richBlock: {
        kind: 'complaint_ticket',
        ticketCode,
        summary,
        waUrl: toWhatsAppLink(
          OUTLET_WA_PHONE,
          `Halo Admin JB Laundry, saya ingin menindaklanjuti tiket keluhan ${ticketCode}: ${summary}`
        ),
      },
      complaintToLog: {
        ticketCode,
        summary,
      },
    };
  }

  return {};
}

export interface ServerChatReplyResult {
  botMessage: ChatWidgetMessage;
  quickChips: ChatQuickChipItem[];
  intent: AiIntentType;
  confidence: number;
  isFallback: boolean;
  complaintToLog?: {
    ticketCode: string;
    summary: string;
  };
}

function mapRawIntentToInboxIntent(rawIntent: string): AiIntentType {
  const upper = rawIntent.toUpperCase();
  if (upper === 'PEMESANAN') return 'PEMESANAN';
  if (upper === 'TANYA_STATUS' || upper === 'LACAK_STATUS') return 'TANYA_STATUS';
  if (upper === 'KELUHAN') return 'KELUHAN';
  if (upper === 'OUT_OF_DOMAIN') return 'OUT_OF_DOMAIN';
  return 'TANYA_TARIF';
}

function mapRawIntentToSourceMeta(
  rawIntent: string,
  isFallback: boolean
): ChatMetaIntent | undefined {
  if (isFallback) return 'FALLBACK';
  const upper = rawIntent.toUpperCase();
  if (upper === 'OUT_OF_DOMAIN') return undefined;
  if (upper === 'PEMESANAN') return 'PEMESANAN';
  if (upper === 'TANYA_STATUS' || upper === 'LACAK_STATUS') return 'LACAK_STATUS';
  if (upper === 'KELUHAN') return 'KELUHAN';
  if (upper === 'INFO_FAQ' || upper === 'INFO_LAYANAN') return 'INFO_FAQ';
  return 'INFO_LAYANAN';
}

export function resolveServerChatReply(
  apiResponse: BackendChatUiResponse,
  rawUserText: string,
  now: Date = new Date()
): ServerChatReplyResult {
  const rawIntent = (
    apiResponse.intent ??
    apiResponse.message?.meta?.resolved_intents?.[0] ??
    apiResponse.message?.meta?.classifier_top_intent ??
    ''
  ).toUpperCase();

  const isFallback = Boolean(
    apiResponse.is_fallback ?? apiResponse.message?.meta?.is_fallback
  );
  const mappedIntent = mapRawIntentToInboxIntent(rawIntent);
  const state: ChatWidgetMessage['state'] =
    rawIntent === 'OUT_OF_DOMAIN' ? 'guardrail' : 'text';
  const sourceMeta = mapRawIntentToSourceMeta(rawIntent, isFallback);

  const serverActionDisplay = buildRichBlockFromServerAction(apiResponse, rawUserText);
  const replyText =
    serverActionDisplay.overrideReply ||
    apiResponse.reply?.trim() ||
    apiResponse.message?.text?.trim() ||
    'Maaf Kak, respons asisten belum dapat dimuat. Silakan coba lagi.';

  const rawBlock = apiResponse.ui_block ?? apiResponse.message?.blocks?.[0] ?? null;
  const resolvedRichBlock =
    serverActionDisplay.richBlock ??
    (!apiResponse.server_action_result
      ? mapServerUiBlockToRichBlock(rawBlock, rawUserText)
      : undefined);

  const complaintToLog =
    serverActionDisplay.complaintToLog ??
    (resolvedRichBlock?.kind === 'complaint_ticket'
      ? {
          ticketCode: resolvedRichBlock.ticketCode,
          summary: resolvedRichBlock.summary,
        }
      : undefined);

  const rawQuickReplies =
    apiResponse.quick_replies && apiResponse.quick_replies.length > 0
      ? apiResponse.quick_replies
      : (apiResponse.message?.quick_replies ?? []).map((label) => ({
          label,
          prompt: label,
        }));

  const quickChips: ChatQuickChipItem[] =
    rawQuickReplies.length > 0
      ? rawQuickReplies.slice(0, 4).map((qr, idx) => ({
          id: `api-qr-${now.getTime()}-${idx}`,
          label: qr.label,
          prompt: qr.prompt || qr.label,
          variant: 'default',
          action: 'SEND_PROMPT',
        }))
      : DEFAULT_QUICK_CHIPS;

  const rawConf = apiResponse.message?.meta?.classifier_confidence;
  const confidence =
    typeof rawConf === 'number' && Number.isFinite(rawConf)
      ? Math.round(rawConf <= 1 ? rawConf * 100 : rawConf)
      : isFallback
      ? 65
      : 95;

  return {
    botMessage: {
      id: `bot-${now.getTime()}-${Math.random().toString(36).slice(2, 5)}`,
      role: 'bot',
      state,
      text: replyText,
      timeLabel: formatChatClock(now),
      richBlock: resolvedRichBlock,
      sourceMeta,
    },
    quickChips,
    intent: mappedIntent,
    confidence,
    isFallback,
    complaintToLog,
  };
}

function extractPickupPrefill(rawText: string): ChatPrefillData {
  const lower = rawText.toLowerCase();
  const tags: string[] = [];
  let locationType: ChatPrefillData['locationType'];
  let locationLabel: string | undefined;
  let speedLabel: string | undefined;
  let satuanLabel: string | undefined;

  if (/pos|wisma\s*sani|titip\s*pos/i.test(lower)) {
    locationType = 'POS_WISMA_SANI';
    locationLabel = 'Pos Wisma Sani';
    tags.push('Pos Wisma Sani');
  } else if (/antar\s*(?:ke\s*)?outlet/i.test(lower)) {
    locationType = 'OUTLET';
    locationLabel = 'Antar ke Outlet';
    tags.push('Antar ke Outlet');
  } else if (/rumah|jemput\s*di\s*rumah|alamat/i.test(lower)) {
    locationType = 'RUMAH';
    locationLabel = 'Alamat Rumah';
    tags.push('Alamat Rumah');
  }

  if (/kilat|12\s*jam/i.test(lower)) {
    speedLabel = 'Kilat · 12 jam';
    tags.push('Kilat · 12 jam');
  } else if (/express|ekspres|24\s*jam/i.test(lower)) {
    speedLabel = 'Express · 24 jam';
    tags.push('Express · 24 jam');
  } else if (/reguler|3\s*hari/i.test(lower)) {
    speedLabel = 'Reguler · 3 hari';
    tags.push('Reguler · 3 hari');
  }

  const satuanMatches: string[] = [];
  if (/bed\s*cover|bedcover/i.test(lower)) satuanMatches.push('Bed cover');
  if (/sprei/i.test(lower)) satuanMatches.push('Sprei');
  if (/selimut/i.test(lower)) satuanMatches.push('Selimut');
  if (/dry\s*clean/i.test(lower)) satuanMatches.push('Dry Clean');
  if (/\bjas\b|blazer/i.test(lower)) satuanMatches.push('Jas');
  if (/sepatu/i.test(lower)) satuanMatches.push('Sepatu');

  if (satuanMatches.length > 0) {
    satuanLabel = satuanMatches.join(', ');
    tags.push(...satuanMatches);
  }

  const noteParts: string[] = [];
  if (speedLabel) noteParts.push(`Paket: ${speedLabel}`);
  if (satuanLabel) noteParts.push(`Item: ${satuanLabel}`);
  if (/pisah|putih|noda/i.test(lower)) {
    noteParts.push(rawText.trim());
  }

  return {
    locationType,
    locationLabel,
    speedLabel,
    satuanLabel,
    note: noteParts.length > 0 ? noteParts.join(' · ') : undefined,
    tags,
  };
}

function extractOrderCodeReference(rawText: string): string | null {
  const trackingMatch = rawText.match(
    /(?<![A-Za-z0-9_#])#?(JBL[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5})(?![A-Za-z0-9_%-])/i
  );
  if (trackingMatch) {
    return trackingMatch[1].toUpperCase();
  }
  const uuidMatch = rawText.match(
    /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i
  );
  if (uuidMatch) return uuidMatch[0];
  return null;
}

/**
 * Mitigasi IDOR (CS042-120 & CS042-135): pencarian status publik HANYA mengizinkan
 * kode lacak 8 karakter (`JBLXXXXX`) atau UUID order — dilarang mencocokkan nama
 * maupun `order_code` sekuensial.
 */
function findOrderFromQuery(rawText: string, orders: OrderRecord[]): OrderRecord | undefined {
  const ref = extractOrderCodeReference(rawText);
  if (!ref) return undefined;
  return orders.find(
    (o) =>
      o.trackingCode?.toUpperCase() === ref.toUpperCase() ||
      o.id.toLowerCase() === ref.toLowerCase()
  );
}

export interface LocalChatReplyResult {
  botMessage: ChatWidgetMessage;
  quickChips: ChatQuickChipItem[];
  complaintToLog?: {
    ticketCode: string;
    summary: string;
  };
}

/**
 * Mesin intent & respons lokal untuk Asisten JB Laundry (4 Intent + Handoff + Guardrail).
 * Menghasilkan Server-Driven UI Blocks yang konsisten dengan katalog tarif resmi.
 */
export function buildLocalChatReply(
  rawText: string,
  orders: OrderRecord[],
  catalog: TariffCatalog = DEFAULT_TARIFF_CATALOG,
  now: Date = new Date()
): LocalChatReplyResult {
  const trimmed = rawText.trim();
  const lower = trimmed.toLowerCase();
  const timeLabel = formatChatClock(now);
  const msgId = `bot-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`;

  const isOperationalHourQuery =
    /(?:jam\s+(?:buka|tutup|operasional)|(?:buka|tutup)\s+jam|jam\s+berapa)/i.test(lower);
  const isOrderIntent =
    /(?:mau\s+(?:ngelaundry|laundry|cuci|pesan|order|titip)|pesan\s+laundry|pick[\s-]?up|jemput|taruh\s+(?:di\s+)?pos|wisma\s+sani)/i.test(
      lower
    );
  const isComplaintIntent =
    /(?:keluhan|komplain|luntur|kurang\s+satu|hilang|rusak|sobek|bau|kecewa|lapor\s+keluhan)/i.test(
      lower
    );
  const isTrackingIntent =
    /(?:lacak|kode\s+lacak|status|nota|sudah\s+selesai|udah\s+selesai|kapan\s+selesai|ord-\d+|jbl-\d+|\bjbl[a-z0-9]{5}\b)/i.test(
      lower
    );
  const isPriceIntent =
    /(?:harga|tarif|biaya|express|kilat|reguler|cuci\s*(?:saja|kering|lipat)|setrika|treatment|noda|bed\s*cover|bedcover|sprei|selimut|gorden|blazer|\bjas\b|sepatu|satuan|dry\s*clean)/i.test(
      lower
    ) ||
    (/\bberapa\b/i.test(lower) && !isOperationalHourQuery);
  const isHandoffIntent =
    /(?:admin|owner|pemilik|pak\s+mujahidin|pak\s+hadi|bicara\s+langsung|hubungi|telepon|nomor\s+wa|cs\b)/i.test(
      lower
    );
  const isFaqIntent =
    !isComplaintIntent &&
    !isTrackingIntent &&
    !isOrderIntent &&
    !isPriceIntent &&
    /(?:jam\s+buka|buka\s+jam|tutup|hari\s+minggu|jam\s+operasional|jam\s+berapa|alamat|lokasi|dimana|di\s+mana|duren\s+sawit|pembayaran|bayar|qris|transfer|bca|tunai|cash)/i.test(
      lower
    );
  const isGreetingOnly =
    !isComplaintIntent &&
    !isTrackingIntent &&
    !isOrderIntent &&
    !isPriceIntent &&
    !isFaqIntent &&
    /^(?:halo+|hai+|hi+|selamat\s+(?:pagi|siang|sore|malam)|assalamu'?alaikum|permisi|pagi|siang|sore|malam)(?:[\s,!?.]+(?:kak|admin|min|jb\s*laundry))*[\s,!?.]*$/i.test(
      trimmed
    );

  // 1. Keluhan -> Tiket Keluhan + Eskalasi ke Pemilik
  if (isComplaintIntent) {
    const ticketNum = String(Math.floor(100 + (now.getTime() % 900))).padStart(3, '0');
    const ticketCode = `#KLP-${ticketNum}`;
    const cleanSummary =
      trimmed.length > 8 && !/^saya mau lapor keluhan cucian$/i.test(trimmed)
        ? trimmed
        : 'Keluhan pelanggan menunggu tindak lanjut pemilik outlet.';
    const waText = `Halo ${OUTLET_OWNER_NAME} / Admin JB Laundry, saya ingin menindaklanjuti tiket keluhan ${ticketCode}: ${cleanSummary}`;

    return {
      botMessage: {
        id: msgId,
        role: 'bot',
        state: 'text',
        text: 'Mohon maaf atas ketidaknyamanannya, Kak. Keluhan Kakak sudah kami catat dan teruskan ke pemilik outlet.',
        timeLabel,
        sourceMeta: 'KELUHAN',
        richBlock: {
          kind: 'complaint_ticket',
          ticketCode,
          summary: cleanSummary,
          waUrl: toWhatsAppLink(OUTLET_WA_PHONE, waText),
        },
      },
      quickChips: [
        ...DEFAULT_QUICK_CHIPS.slice(0, 3),
        {
          id: 'chip-buka-pickup-after-klp',
          label: 'Buka Form Pick-Up',
          variant: 'contextual',
          action: 'OPEN_PICKUP',
        },
      ],
      complaintToLog: {
        ticketCode,
        summary: cleanSummary,
      },
    };
  }

  // 2. Human Handoff langsung ke Admin / Pak Mujahidin
  if (isHandoffIntent && !isPriceIntent && !isOrderIntent && !isTrackingIntent) {
    const waUrl = toWhatsAppLink(
      OUTLET_WA_PHONE,
      'Halo Pak Mujahidin / Admin JB Laundry, saya ingin bertanya langsung melalui WhatsApp.'
    );
    return {
      botMessage: {
        id: msgId,
        role: 'bot',
        state: 'text',
        text: 'Baik Kak, berikut tautan langsung untuk terhubung dengan admin JB Laundry di WhatsApp.',
        timeLabel,
        sourceMeta: 'INFO_LAYANAN',
        richBlock: {
          kind: 'action_card',
          variant: 'whatsapp_handoff',
          title: 'Hubungi Admin JB Laundry',
          description: 'Ingin bicara langsung dengan Pak Mujahidin? Lanjutkan lewat WhatsApp.',
          ctaLabel: 'Chat via WhatsApp',
          waUrl,
        },
      },
      quickChips: DEFAULT_QUICK_CHIPS,
    };
  }

  // 3. Lacak Status Pesanan (wajib kode lacak 8 karakter JBLXXXXX demi keamanan IDOR CS042-135)
  if (isTrackingIntent) {
    const orderRef = extractOrderCodeReference(trimmed);
    if (!orderRef) {
      return {
        botMessage: {
          id: msgId,
          role: 'bot',
          state: 'text',
          text: 'Untuk melacak status cucian secara aman, silakan ketik kode lacak 8 karakter Anda pada nota atau pesan WhatsApp (contoh: JBL7K9M2). Pencarian menggunakan nama atau nomor nota tidak diaktifkan demi privasi pelanggan.',
          timeLabel,
          sourceMeta: 'LACAK_STATUS',
        },
        quickChips: DEFAULT_QUICK_CHIPS,
      };
    }

    const matchedOrder = findOrderFromQuery(trimmed, orders);
    if (!matchedOrder) {
      const waUrl = toWhatsAppLink(
        OUTLET_WA_PHONE,
        `Halo Admin JB Laundry, saya ingin mengecek status cucian dengan kode lacak: ${orderRef}`
      );
      return {
        botMessage: {
          id: msgId,
          role: 'bot',
          state: 'text',
          text: `Maaf Kak, pesanan dengan kode lacak ${orderRef} belum ditemukan. Pastikan kode lacak 8 karakter sesuai format JBLXXXXX (contoh: JBL7K9M2) atau hubungi admin via WhatsApp.`,
          timeLabel,
          sourceMeta: 'LACAK_STATUS',
          richBlock: {
            kind: 'order_status',
            variant: 'not_found',
            waUrl,
          },
        },
        quickChips: DEFAULT_QUICK_CHIPS,
      };
    }

    const isReadyOrDone =
      matchedOrder.status === 'READY_PICKUP' ||
      matchedOrder.status === 'READY_DELIVERY' ||
      matchedOrder.status === 'COMPLETED';
    const isCancelled = matchedOrder.status === 'CANCELLED';
    const payLabel = matchedOrder.paymentStatus === 'PAID' ? 'Lunas' : 'Belum Lunas';
    const displayRef = matchedOrder.trackingCode || `#${matchedOrder.orderCode}`;

    return {
      botMessage: {
        id: msgId,
        role: 'bot',
        state: 'text',
        text: isCancelled
          ? `Pesanan ${displayRef} berstatus dibatalkan.`
          : isReadyOrDone
          ? `Kabar baik Kak! Pesanan ${displayRef} sudah ${getReadableOrderStatus(
              matchedOrder.status
            ).toLowerCase()}.`
          : `Berikut status terbaru pesanan ${displayRef}:`,
        timeLabel,
        sourceMeta: 'LACAK_STATUS',
        richBlock: {
          kind: 'order_status',
          variant: isCancelled ? 'cancelled' : isReadyOrDone ? 'ready' : 'in_progress',
          orderCode: `#${matchedOrder.orderCode}`,
          trackingCode: matchedOrder.trackingCode ?? undefined,
          statusLabel: getReadableOrderStatus(matchedOrder.status),
          timeLabelKey: isReadyOrDone ? 'Selesai' : 'Estimasi',
          timeText: `${matchedOrder.estimateShortLabel} WIB`,
          paymentLabelKey: 'Pembayaran',
          paymentText: payLabel,
        },
      },
      quickChips: [
        ...DEFAULT_QUICK_CHIPS.slice(0, 2),
        {
          id: 'chip-pickup-ctx',
          label: 'Buka Form Pick-Up',
          variant: 'contextual',
          action: 'OPEN_PICKUP',
        },
      ],
    };
  }

  // 4. Pemesanan / Pick-Up
  if (isOrderIntent) {
    const prefill = extractPickupPrefill(trimmed);
    const hasPrefillTags = prefill.tags.length > 0;

    return {
      botMessage: {
        id: msgId,
        role: 'bot',
        state: 'text',
        text: 'Siap, Kak. Supaya kasir bisa langsung jemput & timbang, isi form pick-up dulu ya.',
        timeLabel,
        sourceMeta: 'PEMESANAN',
        richBlock: {
          kind: 'action_card',
          variant: hasPrefillTags ? 'pickup_prefilled' : 'pickup_form',
          title: 'Isi Form Pick-Up & Checklist Cucian',
          description: hasPrefillTags
            ? 'Detail lokasi & layanan dari percakapan sudah disiapkan di formulir.'
            : 'Biar jumlah baju & jenis totebag tercatat rapi sebelum dijemput.',
          ctaLabel: hasPrefillTags ? 'Lanjut Form Pick-Up' : 'Buka Form Pick-Up',
          prefill: hasPrefillTags ? prefill : undefined,
        },
      },
      quickChips: [
        DEFAULT_QUICK_CHIPS[0],
        DEFAULT_QUICK_CHIPS[2],
        {
          id: 'chip-open-pickup-ctx',
          label: 'Buka Form Pick-Up',
          variant: 'contextual',
          action: 'OPEN_PICKUP',
          prefill: hasPrefillTags ? prefill : undefined,
        },
      ],
    };
  }

  // 5. Tanya Tarif / Layanan (RAG Harga Resmi)
  if (isPriceIntent) {
    const mentionsSetrikaOrTreatment =
      /(?:setrika|treatment|noda)/i.test(lower) && !/cuci\s*(?:\+|komplit|lengkap|express|kilat|reguler)/i.test(lower);
    const mentionsSatuanOnly =
      /(?:sprei|selimut|gorden|blazer|\bjas\b|sepatu|satuan|dry\s*clean)/i.test(lower) &&
      !/(?:kilo|reguler|express|kilat|cuci\s+saja|setrika)/i.test(lower);

    if (mentionsSetrikaOrTreatment) {
      const rows: ChatPriceRow[] = [];
      if (catalog.ironOnly.REGULER.isActive) {
        rows.push({
          label: `Setrika Reguler · ${catalog.ironOnly.REGULER.durationLabel}`,
          price: `${formatRupiah(catalog.ironOnly.REGULER.pricePerKg)}/kg`,
          highlighted: /reguler|setrika/i.test(lower) && !/express|kilat/i.test(lower),
        });
      }
      if (catalog.ironOnly.EXPRESS.isActive) {
        rows.push({
          label: `Setrika Express · ${catalog.ironOnly.EXPRESS.durationLabel}`,
          price: `${formatRupiah(catalog.ironOnly.EXPRESS.pricePerKg)}/kg`,
          highlighted: /express|ekspres/i.test(lower),
        });
      }
      if (catalog.ironOnly.KILAT.isActive) {
        rows.push({
          label: `Setrika Kilat · ${catalog.ironOnly.KILAT.durationLabel}`,
          price: `${formatRupiah(catalog.ironOnly.KILAT.pricePerKg)}/kg`,
          highlighted: /kilat/i.test(lower),
        });
      }
      if (catalog.treatmentActive) {
        rows.push({
          label: 'Treatment Noda',
          price: `+${formatRupiah(catalog.treatmentFee)}/nota`,
          highlighted: /treatment|noda/i.test(lower),
          dividerBefore: rows.length > 0,
        });
      }

      if (rows.length > 0) {
        return {
          botMessage: {
            id: msgId,
            role: 'bot',
            state: 'text',
            text: 'Berikut tarif layanan setrika saja dan penanganan noda khusus:',
            timeLabel,
            sourceMeta: 'INFO_LAYANAN',
            richBlock: {
              kind: 'price_table',
              mode: 'setrika_treatment',
              rows,
              footnote: 'Khusus layanan setrika (non-cuci) & penanganan noda membandel.',
            },
          },
          quickChips: [
            ...DEFAULT_QUICK_CHIPS.slice(0, 3),
            {
              id: 'chip-pickup-after-price',
              label: 'Buka Form Pick-Up',
              variant: 'contextual',
              action: 'OPEN_PICKUP',
            },
          ],
        };
      }
    }

    if (mentionsSatuanOnly) {
      const bedCover = SATUAN_CATALOG.find((i) => i.id === 'bed-cover')?.price ?? 45000;
      const sprei = SATUAN_CATALOG.find((i) => i.id === 'sprei')?.price ?? 20000;
      const jas = SATUAN_CATALOG.find((i) => i.id === 'jas')?.price ?? 35000;
      const sepatu = SATUAN_CATALOG.find((i) => i.id === 'sepatu')?.price ?? 45000;
      const isDryClean = /dry\s*clean/i.test(lower);
      const surcharge = isDryClean ? 14000 : 0;

      const rows: ChatPriceRow[] = [
        {
          label: isDryClean ? 'Bed cover (Dry Clean)' : 'Bed cover',
          price: `${formatRupiah(bedCover + surcharge)}/pcs`,
          highlighted: /bed\s*cover|bedcover/i.test(lower),
        },
        {
          label: isDryClean ? 'Sprei (Dry Clean)' : 'Sprei',
          price: `${formatRupiah(sprei + surcharge)}/pcs`,
          highlighted: /sprei/i.test(lower),
        },
        {
          label: isDryClean ? 'Jas / Blazer (Dry Clean)' : 'Jas / Blazer',
          price: `${formatRupiah(jas + surcharge)}/pcs`,
          highlighted: /\bjas\b|blazer/i.test(lower),
        },
        {
          label: isDryClean ? 'Sepatu (Dry Clean)' : 'Sepatu',
          price: `${formatRupiah(sepatu + surcharge)}/psg`,
          highlighted: /sepatu/i.test(lower),
        },
      ];

      return {
        botMessage: {
          id: msgId,
          role: 'bot',
          state: 'text',
          text: isDryClean
            ? 'Tersedia layanan Dry Clean (+Rp14.000 dari tarif satuan standar):'
            : 'Berikut daftar tarif layanan satuan di JB Laundry:',
          timeLabel,
          sourceMeta: 'INFO_LAYANAN',
          richBlock: {
            kind: 'price_table',
            mode: 'satuan',
            rows,
            footnote: 'Tarif satuan menyesuaikan ukuran & bahan. Dry Clean tersedia +Rp14.000/item.',
          },
        },
        quickChips: [
          ...DEFAULT_QUICK_CHIPS.slice(0, 3),
          {
            id: 'chip-pickup-after-satuan',
            label: 'Buka Form Pick-Up',
            variant: 'contextual',
            action: 'OPEN_PICKUP',
          },
        ],
      };
    }

    const asksCuciSaja = /cuci\s*(?:saja|kering|lipat)/i.test(lower);
    const activeKiloanMap = asksCuciSaja ? catalog.washOnly : catalog.complete;
    const bedCoverPrice = SATUAN_CATALOG.find((i) => i.id === 'bed-cover')?.price ?? 45000;

    const rows: ChatPriceRow[] = [];
    if (activeKiloanMap.REGULER.isActive) {
      rows.push({
        label: `${activeKiloanMap.REGULER.label} · ${activeKiloanMap.REGULER.durationLabel}`,
        price: `${formatRupiah(activeKiloanMap.REGULER.pricePerKg)}/kg`,
        highlighted: /reguler|3\s*hari/i.test(lower),
      });
    }
    if (activeKiloanMap.EXPRESS.isActive) {
      rows.push({
        label: `${activeKiloanMap.EXPRESS.label} · ${activeKiloanMap.EXPRESS.durationLabel}`,
        price: `${formatRupiah(activeKiloanMap.EXPRESS.pricePerKg)}/kg`,
        highlighted: /express|ekspres|24\s*jam/i.test(lower),
      });
    }
    if (activeKiloanMap.KILAT.isActive) {
      rows.push({
        label: `${activeKiloanMap.KILAT.label} · ${activeKiloanMap.KILAT.durationLabel}`,
        price: `${formatRupiah(activeKiloanMap.KILAT.pricePerKg)}/kg`,
        highlighted: /kilat|12\s*jam/i.test(lower),
      });
    }
    rows.push({
      label: 'Bed cover',
      price: `${formatRupiah(bedCoverPrice)}/pcs`,
      highlighted: /bed\s*cover|bedcover/i.test(lower),
      dividerBefore: rows.length > 0,
    });

    return {
      botMessage: {
        id: msgId,
        role: 'bot',
        state: 'text',
        text: asksCuciSaja
          ? 'Bisa, Kak. Tarif cuci saja (tanpa setrika) per kilo:'
          : 'Bisa, Kak. Tarif cuci komplit per kilo:',
        timeLabel,
        sourceMeta: 'INFO_LAYANAN',
        richBlock: {
          kind: 'price_table',
          mode: 'kiloan',
          rows,
          footnote: `Cuci saja Reguler ${formatRupiah(catalog.washOnly.REGULER.pricePerKg)}/kg. Harga final setelah ditimbang di outlet.`,
        },
      },
      quickChips: [
        ...DEFAULT_QUICK_CHIPS.slice(0, 3),
        {
          id: 'chip-pickup-after-kiloan',
          label: 'Buka Form Pick-Up',
          variant: 'contextual',
          action: 'OPEN_PICKUP',
        },
      ],
    };
  }

  // 6. Info FAQ Operasional (Jam buka, alamat, metode pembayaran)
  if (isFaqIntent) {
    const outletHoursText = /wib$/i.test(OUTLET_HOURS.trim())
      ? OUTLET_HOURS.trim()
      : `${OUTLET_HOURS.trim()} WIB`;
    const parts: string[] = [];
    if (/(?:jam|buka|tutup|operasional|minggu)/i.test(lower)) {
      parts.push(`Jam operasional ${OUTLET_NAME}: ${outletHoursText} (setiap hari Senin–Minggu).`);
    }
    if (/(?:alamat|lokasi|dimana|di\s+mana|duren\s+sawit|outlet)/i.test(lower)) {
      parts.push(`Outlet berlokasi di ${OUTLET_ADDRESS}.`);
    }
    if (/(?:bayar|pembayaran|qris|transfer|bca|tunai|cash)/i.test(lower)) {
      parts.push('Pembayaran dapat menggunakan Tunai (Cash), QRIS, maupun Transfer BCA.');
    }
    const text =
      parts.length > 0
        ? `${parts.join(' ')} Ada lagi yang bisa saya bantu, Kak?`
        : `${OUTLET_NAME} beroperasi setiap hari (${outletHoursText}) di ${OUTLET_ADDRESS} dan menerima pembayaran Tunai, QRIS, maupun Transfer BCA.`;

    return {
      botMessage: {
        id: msgId,
        role: 'bot',
        state: 'text',
        text,
        timeLabel,
        sourceMeta: 'INFO_FAQ',
      },
      quickChips: DEFAULT_QUICK_CHIPS,
    };
  }

  // 7. Sapaan ringan
  if (isGreetingOnly) {
    return {
      botMessage: {
        id: msgId,
        role: 'bot',
        state: 'text',
        text: 'Halo, Kak! Saya Asisten JB Laundry. Mau cek daftar tarif, pesan pick-up, lacak status nota, atau tanya jam buka dan lokasi outlet?',
        timeLabel,
        sourceMeta: 'INFO_FAQ',
      },
      quickChips: DEFAULT_QUICK_CHIPS,
    };
  }

  // 8. Out-of-Domain (Guardrail)
  return {
    botMessage: {
      id: msgId,
      role: 'bot',
      state: 'guardrail',
      text: 'Maaf Kak, saya hanya bisa membantu seputar layanan JB Laundry (tarif, pick-up, lacak cucian, atau keluhan).',
      timeLabel,
    },
    quickChips: DEFAULT_QUICK_CHIPS,
  };
}
