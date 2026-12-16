import { Order } from '@prisma/client';
import fastApiClient from '../config/axios';
import { BUSINESS_NAME, BUSINESS_TIMEZONE, FASTAPI_LLM_TIMEOUT_MS } from '../config/env';
import prisma from '../config/prisma';
import { diffDays, toBusinessDateString } from '../utils/dateRange';
import { formatDateTimeId, formatRupiah } from '../utils/format';
import { normalizePhoneLocal, toWaNumber } from '../utils/phone';
import { IRONING_SERVICES, isWashOnlyReguler } from './pricing.service';
import { buildReceipt, buildWaMeUrl, buildWhatsAppText, loadOrder, Receipt } from './receipt.service';

export type DraftMessageContext =
  | 'ORDER_CONFIRMATION'
  | 'READY_PICKUP'
  | 'PAYMENT_REMINDER'
  | 'CHURN_WINBACK';

export type DraftMessageSource =
  | 'FASTAPI_LLM'
  | 'FASTAPI_FALLBACK'
  | 'FALLBACK_RECEIPT'
  | 'LOCAL_TEMPLATE';

export interface DraftMessageInput {
  context?: DraftMessageContext;
  order_id?: string;
  order_code?: string;
  customer_name?: string;
  customer_phone?: string | null;
  service_name?: string;
  total_price?: number;
  estimated_completion?: string;
  payment_status?: 'LUNAS' | 'BELUM_LUNAS';
  recency_hari?: number;
}

export interface DraftMessageResult {
  context: DraftMessageContext;
  order_id: string | null;
  order_code: string | null;
  draft_text: string;
  wa_link: string | null;
  receipt_url: string | null;
  is_fallback: boolean;
  source: DraftMessageSource;
}

interface FastApiDraftMessageResponse {
  status?: string;
  draft_text?: string;
  wa_link?: string | null;
  is_fallback?: boolean;
}

export interface DraftGeneratorDeps {
  loadOrderById: typeof loadOrder;
  findLatestCustomerOrder: (normalizedPhone: string) => Promise<{ customer_name: string; created_at: Date } | null>;
  postFastApiDraft: (payload: Record<string, unknown>, timeoutMs: number) => Promise<FastApiDraftMessageResponse>;
  now: () => Date;
}

const defaultDeps: DraftGeneratorDeps = {
  loadOrderById: loadOrder,
  findLatestCustomerOrder: (normalizedPhone: string) =>
    prisma.order.findFirst({
      where: {
        customer_phone: normalizedPhone,
        order_status: { not: 'CANCELLED' },
      },
      orderBy: { created_at: 'desc' },
      select: { customer_name: true, created_at: true },
    }),
  postFastApiDraft: async (payload, timeoutMs) => {
    const response = await fastApiClient.post<FastApiDraftMessageResponse>('/api/v1/draft-message', payload, {
      timeout: timeoutMs,
    });
    return response.data;
  },
  now: () => new Date(),
};

// Hapus simbol emoji/pictograph agar patuh pedoman zero-emoji JB Laundry.
export const stripEmojis = (text: string): string =>
  text
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export const ensureReceiptUrlInDraft = (draftText: string, receiptUrl: string): string => {
  if (!receiptUrl || draftText.includes(receiptUrl)) {
    return draftText;
  }
  return `${draftText}\n\nNota digital: ${receiptUrl}`;
};

const formatOrderServiceLabel = (receipt: Receipt): string => {
  const { service } = receipt;
  const isIroningOnly = service.laundry_type === 'KHUSUS' && IRONING_SERVICES.has(service.additional_service);
  const isWashOnly =
    service.clothing_type !== 'SATUAN' &&
    isWashOnlyReguler(
      service.laundry_type as Order['laundry_type'],
      service.additional_service as Order['additional_service']
    );
  const primaryName = isIroningOnly || isWashOnly ? service.additional_service_name : service.laundry_type_name;

  if (service.clothing_type === 'SATUAN') return `Cucian Satuan (${primaryName})`;
  if (service.clothing_type === 'BIASA_SATUAN') return `${primaryName} + Satuan`;
  return primaryName;
};

export const buildReadyPickupTemplate = (receipt: Receipt): string => {
  const isDelivery = receipt.order_source === 'WHATSAPP';
  const statusHint = isDelivery
    ? 'sudah selesai diproses dan siap diantar oleh kurir kami.'
    : 'sudah selesai diproses dan siap diambil di outlet.';
  const paymentNote =
    receipt.payment.status === 'PAID'
      ? 'Status pembayaran sudah lunas. Terima kasih!'
      : `Sisa tagihan sebesar ${formatRupiah(receipt.payment.amount_due)} dapat dibayar via Cash, QRIS, atau Transfer BCA.`;

  return [
    `Halo Kak ${receipt.customer_name},`,
    `cucian Anda di ${receipt.business_name} (No. Nota ${receipt.order_code} / Kode Lacak ${receipt.tracking_code}) ${statusHint}`,
    '',
    paymentNote,
    `Nota digital: ${receipt.receipt_url}`,
  ].join('\n');
};

export const buildPaymentReminderTemplate = (receipt: Receipt): string => {
  if (receipt.payment.amount_due <= 0 || receipt.payment.status === 'PAID') {
    return [
      `Halo Kak ${receipt.customer_name},`,
      `pembayaran untuk pesanan ${receipt.order_code} (Kode Lacak ${receipt.tracking_code}) di ${receipt.business_name} sudah tercatat Lunas sebesar ${formatRupiah(receipt.pricing.total_price)}. Terima kasih!`,
      `Nota digital: ${receipt.receipt_url}`,
    ].join('\n');
  }

  return [
    `Halo Kak ${receipt.customer_name},`,
    `kami informasikan pesanan Anda di ${receipt.business_name} (No. Nota ${receipt.order_code} / Kode Lacak ${receipt.tracking_code}) masih memiliki sisa tagihan sebesar ${formatRupiah(receipt.payment.amount_due)} dari total ${formatRupiah(receipt.pricing.total_price)}.`,
    '',
    'Pembayaran dapat dilakukan melalui Cash, QRIS, atau Transfer BCA ya, Kak.',
    `Nota digital: ${receipt.receipt_url}`,
  ].join('\n');
};

export const buildChurnWinbackTemplate = ({
  customerName,
  recencyHari,
  businessName = BUSINESS_NAME,
}: {
  customerName: string;
  recencyHari: number | null;
  businessName?: string;
}): string => {
  const sinceText =
    recencyHari !== null && recencyHari > 0
      ? `Terakhir kali kami melayani cucian Kakak sekitar ${recencyHari} hari yang lalu.`
      : 'Sudah cukup lama kami tidak melayani cucian Kakak.';

  return [
    `Halo Kak ${customerName}, salam hangat dari ${businessName}!`,
    sinceText,
    '',
    'Jika sedang ada tumpukan cucian di rumah, kami siap membantu layanan cuci komplit, cuci saja, setrika saja, maupun antar-jemput tanpa repot. Balas pesan ini jika ingin dibantu jadwalkan penjemputan ya, Kak.',
  ].join('\n');
};

export const buildManualOrderConfirmationFallback = ({
  customerName,
  orderCode,
  serviceName,
  totalPrice,
  estimatedCompletion,
  paymentStatus,
}: {
  customerName: string;
  orderCode?: string | null;
  serviceName: string;
  totalPrice: number;
  estimatedCompletion: string;
  paymentStatus: 'LUNAS' | 'BELUM_LUNAS';
}): string => {
  const orderRef = orderCode ? ` (No. Nota: ${orderCode})` : '';
  const paymentNote =
    paymentStatus === 'LUNAS'
      ? 'Sudah Lunas (Terima kasih!)'
      : 'Belum Lunas (Dapat dibayar via Cash / QRIS / Transfer BCA)';

  return [
    `Halo Kak ${customerName}, terima kasih sudah mempercayakan cucian di ${BUSINESS_NAME}${orderRef}.`,
    '',
    'Rincian Pesanan:',
    `- Layanan: ${serviceName}`,
    `- Total Tagihan: ${formatRupiah(totalPrice)}`,
    `- Status Pembayaran: ${paymentNote}`,
    `- Estimasi Selesai: ${estimatedCompletion}`,
    '',
    'Jika ada pertanyaan, silakan balas pesan ini ya, Kak. Terima kasih!',
  ].join('\n');
};

const safeWaLink = (rawPhone: string | null | undefined, draftText: string): string | null => {
  if (!rawPhone) return null;
  const waNumber = toWaNumber(rawPhone);
  return waNumber ? buildWaMeUrl(waNumber, draftText) : null;
};

export const generateContextualDraft = async (
  input: DraftMessageInput,
  deps: DraftGeneratorDeps = defaultDeps
): Promise<DraftMessageResult> => {
  const context: DraftMessageContext = input.context ?? 'ORDER_CONFIRMATION';

  if (context === 'CHURN_WINBACK') {
    const rawPhone = input.customer_phone?.trim() || null;
    const normalizedPhone = rawPhone ? normalizePhoneLocal(rawPhone) : '';
    const latestOrder = normalizedPhone ? await deps.findLatestCustomerOrder(normalizedPhone) : null;

    const customerName = latestOrder?.customer_name || input.customer_name?.trim() || 'Pelanggan';
    const recencyHari = latestOrder
      ? Math.max(
          diffDays(
            toBusinessDateString(latestOrder.created_at, BUSINESS_TIMEZONE),
            toBusinessDateString(deps.now(), BUSINESS_TIMEZONE)
          ),
          0
        )
      : typeof input.recency_hari === 'number'
        ? input.recency_hari
        : null;

    const draftText = stripEmojis(buildChurnWinbackTemplate({ customerName, recencyHari }));
    return {
      context,
      order_id: null,
      order_code: null,
      draft_text: draftText,
      wa_link: safeWaLink(rawPhone, draftText),
      receipt_url: null,
      is_fallback: false,
      source: 'LOCAL_TEMPLATE',
    };
  }

  if (input.order_id) {
    const { order, info } = await deps.loadOrderById(input.order_id);
    const receipt = buildReceipt(order, info);

    if (context === 'READY_PICKUP') {
      const draftText = stripEmojis(buildReadyPickupTemplate(receipt));
      return {
        context,
        order_id: receipt.id,
        order_code: receipt.order_code,
        draft_text: draftText,
        wa_link: safeWaLink(order.customer_phone, draftText),
        receipt_url: receipt.receipt_url,
        is_fallback: false,
        source: 'LOCAL_TEMPLATE',
      };
    }

    if (context === 'PAYMENT_REMINDER') {
      const draftText = stripEmojis(buildPaymentReminderTemplate(receipt));
      return {
        context,
        order_id: receipt.id,
        order_code: receipt.order_code,
        draft_text: draftText,
        wa_link: safeWaLink(order.customer_phone, draftText),
        receipt_url: receipt.receipt_url,
        is_fallback: false,
        source: 'LOCAL_TEMPLATE',
      };
    }

    const estimatedLabel = receipt.estimated_completion.at
      ? formatDateTimeId(receipt.estimated_completion.at)
      : 'Akan dikonfirmasi kasir';

    try {
      const fastApiData = await deps.postFastApiDraft(
        {
          customer_name: receipt.customer_name,
          order_id: receipt.order_code,
          service_name: formatOrderServiceLabel(receipt),
          total_price: receipt.pricing.total_price,
          estimated_completion: estimatedLabel,
          payment_status: receipt.payment.status === 'PAID' ? 'LUNAS' : 'BELUM_LUNAS',
          phone_number: order.customer_phone,
        },
        FASTAPI_LLM_TIMEOUT_MS
      );

      const cleaned = stripEmojis(String(fastApiData?.draft_text ?? ''));
      if (!cleaned) {
        throw new Error('Respons FastAPI /draft-message tidak memuat draft_text');
      }

      const draftText = ensureReceiptUrlInDraft(cleaned, receipt.receipt_url);
      const isFallback = Boolean(fastApiData?.is_fallback);

      return {
        context,
        order_id: receipt.id,
        order_code: receipt.order_code,
        draft_text: draftText,
        wa_link: safeWaLink(order.customer_phone, draftText),
        receipt_url: receipt.receipt_url,
        is_fallback: isFallback,
        source: isFallback ? 'FASTAPI_FALLBACK' : 'FASTAPI_LLM',
      };
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.warn(`[WARN] [AI Draft Fallback] Gagal memanggil /api/v1/draft-message: ${errorMessage}`);
      const fallbackText = stripEmojis(buildWhatsAppText(receipt));
      return {
        context,
        order_id: receipt.id,
        order_code: receipt.order_code,
        draft_text: fallbackText,
        wa_link: safeWaLink(order.customer_phone, fallbackText),
        receipt_url: receipt.receipt_url,
        is_fallback: true,
        source: 'FALLBACK_RECEIPT',
      };
    }
  }

  const customerName = input.customer_name!.trim();
  const serviceName = input.service_name!.trim();
  const totalPrice = input.total_price!;
  const estimatedCompletion = input.estimated_completion!.trim();
  const paymentStatus = input.payment_status ?? 'BELUM_LUNAS';

  try {
    const fastApiData = await deps.postFastApiDraft(
      {
        customer_name: customerName,
        ...(input.order_code ? { order_id: input.order_code } : {}),
        service_name: serviceName,
        total_price: totalPrice,
        estimated_completion: estimatedCompletion,
        payment_status: paymentStatus,
        ...(input.customer_phone ? { phone_number: input.customer_phone } : {}),
      },
      FASTAPI_LLM_TIMEOUT_MS
    );

    const cleaned = stripEmojis(String(fastApiData?.draft_text ?? ''));
    if (!cleaned) {
      throw new Error('Respons FastAPI /draft-message tidak memuat draft_text');
    }

    const isFallback = Boolean(fastApiData?.is_fallback);
    return {
      context,
      order_id: null,
      order_code: input.order_code ?? null,
      draft_text: cleaned,
      wa_link: safeWaLink(input.customer_phone, cleaned) ?? (fastApiData.wa_link || null),
      receipt_url: null,
      is_fallback: isFallback,
      source: isFallback ? 'FASTAPI_FALLBACK' : 'FASTAPI_LLM',
    };
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.warn(`[WARN] [AI Draft Fallback] Mode manual fallback dipakai: ${errorMessage}`);
    const fallbackText = stripEmojis(
      buildManualOrderConfirmationFallback({
        customerName,
        orderCode: input.order_code ?? null,
        serviceName,
        totalPrice,
        estimatedCompletion,
        paymentStatus,
      })
    );
    return {
      context,
      order_id: null,
      order_code: input.order_code ?? null,
      draft_text: fallbackText,
      wa_link: safeWaLink(input.customer_phone, fallbackText),
      receipt_url: null,
      is_fallback: true,
      source: 'LOCAL_TEMPLATE',
    };
  }
};
