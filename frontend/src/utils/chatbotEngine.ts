import {
  ChatPrefillData,
  ChatPriceRow,
  ChatQuickChipItem,
  ChatWidgetMessage,
  OrderRecord,
  TariffCatalog,
  UiOrderStatus,
} from '../types/pos';
import { formatRupiah, formatWeightId, toWhatsAppLink } from './format';
import { DEFAULT_TARIFF_CATALOG, SATUAN_CATALOG } from './pricing';

export const OUTLET_WA_PHONE = '081200000000';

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
    label: 'Lacak Cucian',
    prompt: 'Cek status nota #JBL-241126-014 dong kak',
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
    text: 'Halo Kak! Saya Asisten JB Laundry. Mau cek harga, jadwalkan pick-up, atau lacak cucian?',
    timeLabel: formatChatClock(date),
  };
}

function getReadableOrderStatus(status: UiOrderStatus): string {
  if (status === 'RECEIVED') return 'Diterima';
  if (status === 'WASHING') return 'Sedang Dicuci';
  if (status === 'IRONING') return 'Sedang Disetrika';
  if (status === 'READY_PICKUP') return 'Siap Diambil';
  if (status === 'READY_DELIVERY') return 'Siap Diantar';
  return 'Selesai';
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

function findOrderFromQuery(rawText: string, orders: OrderRecord[]): OrderRecord | undefined {
  const codeMatch = rawText.match(/#?((?:JBL|ORD)-[A-Z0-9-]+)/i);
  if (codeMatch) {
    const queryCode = codeMatch[1].toUpperCase();
    const byExact = orders.find((o) => o.orderCode.toUpperCase() === queryCode);
    if (byExact) return byExact;

    const tail = queryCode.split('-').pop();
    if (tail) {
      const byTail = orders.find((o) => o.orderCode.toUpperCase().endsWith(tail));
      if (byTail) return byTail;
    }
  }

  const shortNumMatch = rawText.match(/(?:nota|ord|order)\s*#?(\d{3})\b/i);
  if (shortNumMatch) {
    const digits = shortNumMatch[1];
    const byDigits = orders.find((o) => o.orderCode.endsWith(digits));
    if (byDigits) return byDigits;
  }

  const lower = rawText.toLowerCase();
  return orders.find((o) => o.customerName && lower.includes(o.customerName.toLowerCase()));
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

  const isOrderIntent =
    /(?:mau\s+(?:ngelaundry|laundry|cuci|pesan|order|titip)|pesan\s+laundry|pick[\s-]?up|jemput|taruh\s+(?:di\s+)?pos|wisma\s+sani)/i.test(
      lower
    );
  const isComplaintIntent =
    /(?:keluhan|komplain|luntur|kurang\s+satu|hilang|rusak|sobek|bau|kecewa|lapor\s+keluhan)/i.test(
      lower
    );
  const isTrackingIntent =
    /(?:lacak|status|nota|sudah\s+selesai|udah\s+selesai|kapan\s+selesai|ord-\d+|jbl-\d+)/i.test(
      lower
    );
  const isPriceIntent =
    /(?:harga|tarif|berapa|biaya|express|kilat|reguler|cuci\s+saja|setrika|treatment|noda|bed\s*cover|bedcover|sprei|selimut|gorden|blazer|\bjas\b|sepatu|satuan|dry\s*clean)/i.test(
      lower
    );
  const isHandoffIntent =
    /(?:admin|owner|pemilik|pak\s+mujahidin|pak\s+hadi|bicara\s+langsung|hubungi|telepon|nomor\s+wa|cs\b)/i.test(
      lower
    );

  // 1. Keluhan -> Tiket Keluhan + Eskalasi ke Pemilik
  if (isComplaintIntent) {
    const ticketNum = String(Math.floor(100 + (now.getTime() % 900))).padStart(3, '0');
    const ticketCode = `#KLP-${ticketNum}`;
    const cleanSummary =
      trimmed.length > 8 && !/^saya mau lapor keluhan cucian$/i.test(trimmed)
        ? trimmed
        : 'Keluhan pelanggan menunggu tindak lanjut pemilik outlet.';
    const waText = `Halo Pak Hadi / Admin JB Laundry, saya ingin menindaklanjuti tiket keluhan ${ticketCode}: ${cleanSummary}`;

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

  // 3. Lacak Status Nota
  if (isTrackingIntent) {
    const matchedOrder = findOrderFromQuery(trimmed, orders);
    if (!matchedOrder) {
      const waUrl = toWhatsAppLink(
        OUTLET_WA_PHONE,
        `Halo Admin JB Laundry, saya ingin mengecek status cucian saya: "${trimmed}"`
      );
      return {
        botMessage: {
          id: msgId,
          role: 'bot',
          state: 'text',
          text: 'Maaf Kak, saya belum menemukan nomor nota yang cocok di sistem. Silakan cek nomor nota atau hubungi admin.',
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
    const serviceText =
      matchedOrder.weightKg > 0
        ? `${matchedOrder.packageLabel.split(' ')[0]} · ${formatWeightId(matchedOrder.weightKg)} kg`
        : matchedOrder.serviceSummary;
    const payLabel = matchedOrder.paymentStatus === 'PAID' ? 'Lunas' : 'Belum Lunas';

    return {
      botMessage: {
        id: msgId,
        role: 'bot',
        state: 'text',
        text: isReadyOrDone
          ? `Kabar baik Kak! Pesanan #${matchedOrder.orderCode} atas nama ${matchedOrder.customerName} sudah ${getReadableOrderStatus(
              matchedOrder.status
            ).toLowerCase()}.`
          : `Berikut status terbaru pesanan #${matchedOrder.orderCode} atas nama ${matchedOrder.customerName}:`,
        timeLabel,
        sourceMeta: 'LACAK_STATUS',
        richBlock: {
          kind: 'order_status',
          variant: isReadyOrDone ? 'ready' : 'in_progress',
          orderId: matchedOrder.id,
          orderCode: `#${matchedOrder.orderCode}`,
          statusLabel: getReadableOrderStatus(matchedOrder.status),
          serviceText,
          timeLabelKey: isReadyOrDone ? 'Selesai' : 'Estimasi',
          timeText: `${matchedOrder.estimateShortLabel} WIB`,
          paymentLabelKey: isReadyOrDone ? 'Pembayaran' : 'Tagihan',
          paymentText: `${formatRupiah(matchedOrder.totalPrice)} · ${payLabel}`,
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
      const rows: ChatPriceRow[] = [
        {
          label: 'Setrika Reguler',
          price: `${formatRupiah(catalog.ironOnly.REGULER.pricePerKg)}/kg`,
          highlighted: /reguler|setrika/i.test(lower) && !/express|kilat/i.test(lower),
        },
        {
          label: 'Setrika Express',
          price: `${formatRupiah(catalog.ironOnly.EXPRESS.pricePerKg)}/kg`,
          highlighted: /express|ekspres/i.test(lower),
        },
        {
          label: 'Setrika Kilat',
          price: `${formatRupiah(catalog.ironOnly.KILAT.pricePerKg)}/kg`,
          highlighted: /kilat/i.test(lower),
        },
        {
          label: 'Treatment Noda',
          price: `+${formatRupiah(catalog.treatmentFee)}/nota`,
          highlighted: /treatment|noda/i.test(lower),
          dividerBefore: true,
        },
      ];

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

    const asksCuciSaja = /cuci\s+saja/i.test(lower);
    const activeKiloanMap = asksCuciSaja ? catalog.washOnly : catalog.complete;
    const bedCoverPrice = SATUAN_CATALOG.find((i) => i.id === 'bed-cover')?.price ?? 45000;

    const rows: ChatPriceRow[] = [
      {
        label: 'Reguler · 3 hari',
        price: `${formatRupiah(activeKiloanMap.REGULER.pricePerKg)}/kg`,
        highlighted: /reguler|3\s*hari/i.test(lower),
      },
      {
        label: 'Express · 24 jam',
        price: `${formatRupiah(activeKiloanMap.EXPRESS.pricePerKg)}/kg`,
        highlighted: /express|ekspres|24\s*jam/i.test(lower),
      },
      {
        label: 'Kilat · 12 jam',
        price: `${formatRupiah(activeKiloanMap.KILAT.pricePerKg)}/kg`,
        highlighted: /kilat|12\s*jam/i.test(lower),
      },
      {
        label: 'Bed cover',
        price: `${formatRupiah(bedCoverPrice)}/pcs`,
        highlighted: /bed\s*cover|bedcover/i.test(lower),
        dividerBefore: true,
      },
    ];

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
          footnote: 'Cuci saja Reguler Rp6.000/kg. Harga final setelah ditimbang di outlet.',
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

  // 6. Out-of-Domain (Guardrail)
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
