/**
 * Eksekusi server_action LOOKUP_ORDER dari endpoint publik POST /chat.
 *
 * Siapa pun bisa mengirim chat, jadi pesanan hanya dicari dengan referensi exact:
 * - UUID order (rahasia tautan nota publik): ringkasan nota + receipt_url, isinya sama dengan nota.
 * - Kode lacak 8 karakter JBLXXXXX (mis. JBL7K9M2): status saja. Kode acak bebas ambigu mencegah enumerasi,
 *   dan tetap tidak membocorkan UUID, tautan nota, nama pelanggan, maupun nominal tagihan.
 * order_code sekuensial (JBL-YYYYMMDD-NNN) dan customer_name sengaja ditolak/diabaikan pada lookup publik.
 */

import { Prisma } from '@prisma/client';
import { PUBLIC_WEB_URL } from '../config/env';
import prisma from '../config/prisma';
import {
  ChatOrderLookupReason,
  ChatOrderReceiptItem,
  ChatOrderStatusItem,
  WebsiteChatServerAction,
  WebsiteChatServerActionResult,
} from '../types/aiDs.types';
import { normalizeTrackingCode } from '../utils/orderCode';

export type ChatOrderLookupResult = Extract<WebsiteChatServerActionResult, { type: 'LOOKUP_ORDER' }>;

export type ChatOrderReference =
  | { kind: 'ORDER_ID'; id: string }
  | { kind: 'TRACKING_CODE'; trackingCode: string }
  | { kind: 'MISSING' }
  | { kind: 'INVALID' };

export interface ChatOrderLookupOutcome {
  result: ChatOrderLookupResult;
  /** Hanya untuk relasi log internal ai_parsing_logs.order_id; tidak dikirim ke klien. */
  linkedOrderId: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CHAT_ORDER_SELECT = {
  id: true,
  order_code: true,
  tracking_code: true,
  customer_name: true,
  order_status: true,
  payment_status: true,
  total_price: true,
  created_at: true,
} satisfies Prisma.OrderSelect;

export type ChatOrderRow = Prisma.OrderGetPayload<{ select: typeof CHAT_ORDER_SELECT }>;

/** Pencarian order lewat kolom unik (id / tracking_code); diganti stub di unit test. */
export type ChatOrderFinder = (where: Prisma.OrderWhereUniqueInput) => Promise<ChatOrderRow | null>;

export const resolveOrderReference = (action: WebsiteChatServerAction): ChatOrderReference => {
  const ref = typeof action.order_id === 'string' ? action.order_id.trim() : '';
  if (!ref) {
    return { kind: 'MISSING' };
  }
  if (UUID_RE.test(ref)) {
    return { kind: 'ORDER_ID', id: ref.toLowerCase() };
  }
  const trackingCode = normalizeTrackingCode(ref);
  return trackingCode ? { kind: 'TRACKING_CODE', trackingCode } : { kind: 'INVALID' };
};

export const toChatOrderStatusItem = (row: ChatOrderRow): ChatOrderStatusItem => ({
  order_code: row.order_code,
  tracking_code: row.tracking_code,
  order_status: row.order_status,
  payment_status: row.payment_status,
  created_at: row.created_at.toISOString(),
});

export const toChatOrderReceiptItem = (row: ChatOrderRow, baseUrl: string = PUBLIC_WEB_URL): ChatOrderReceiptItem => ({
  id: row.id,
  ...toChatOrderStatusItem(row),
  customer_name: row.customer_name,
  total_price: row.total_price,
  receipt_url: `${baseUrl}/nota/${row.id}`,
});

const notFound = (reason: ChatOrderLookupReason): ChatOrderLookupOutcome => ({
  result: { type: 'LOOKUP_ORDER', found: false, matched_by: null, reason, orders: [] },
  linkedOrderId: null,
});

const findOrderForChat: ChatOrderFinder = (where) => prisma.order.findUnique({ where, select: CHAT_ORDER_SELECT });

export const lookupOrderForChat = async (
  action: WebsiteChatServerAction,
  findOrder: ChatOrderFinder = findOrderForChat
): Promise<ChatOrderLookupOutcome> => {
  const reference = resolveOrderReference(action);
  if (reference.kind === 'MISSING') {
    return notFound('ORDER_REFERENCE_REQUIRED');
  }
  if (reference.kind === 'INVALID') {
    return notFound('INVALID_ORDER_REFERENCE');
  }

  let row: ChatOrderRow | null;
  try {
    row = await findOrder(
      reference.kind === 'ORDER_ID' ? { id: reference.id } : { tracking_code: reference.trackingCode }
    );
  } catch (dbError: unknown) {
    const dbErrorMessage = dbError instanceof Error ? dbError.message : String(dbError);
    console.warn(`[WARN] [AI Chat Order Lookup] Gagal membaca status pesanan: ${dbErrorMessage}`);
    return notFound('LOOKUP_UNAVAILABLE');
  }

  if (!row) {
    return notFound('NOT_FOUND');
  }

  return {
    result: {
      type: 'LOOKUP_ORDER',
      found: true,
      matched_by: reference.kind,
      reason: null,
      orders: [reference.kind === 'ORDER_ID' ? toChatOrderReceiptItem(row) : toChatOrderStatusItem(row)],
    },
    linkedOrderId: row.id,
  };
};
