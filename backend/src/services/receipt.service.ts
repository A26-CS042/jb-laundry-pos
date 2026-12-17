/**
 * Nota digital publik & format pesan WhatsApp (wa.me).
 *
 * Nota publik dapat dibuka siapa pun yang memegang tautannya, jadi hanya memuat
 * data yang wajar tercetak di nota kertas: nomor HP disamarkan, alamat jemput,
 * catatan, dan data mentah chat/AI tidak ikut. Nomor lengkap hanya dipakai di
 * tautan wa.me untuk kasir.
 */

import { EstimateSource, Order, OrderStatus, Prisma, Service, Transaction } from '@prisma/client';
import prisma from '../config/prisma';
import { BUSINESS_NAME, PUBLIC_WEB_URL } from '../config/env';
import AppError from '../utils/appError';
import { formatDateTimeId, formatRupiah, formatWeightKg, PAYMENT_METHOD_LABELS } from '../utils/format';
import { maskPhone, toWaNumber } from '../utils/phone';
import { normalizeTrackingCode } from '../utils/orderCode';
import { IRONING_SERVICES, isWashOnlyReguler, resolveSlaHours } from './pricing.service';

const HOUR_MS = 3_600_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TRACK_CODE_LENGTH = 80;

type ServiceInfo = Pick<Service, 'name' | 'default_duration_hours'>;

export interface ReceiptServiceInfo {
  laundry?: ServiceInfo;
  additional?: ServiceInfo;
}

export interface ReceiptSatuanItem {
  id: string;
  name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  size?: 'K' | 'B' | 'J';
  sprei_type?: 'BIASA' | 'RAMPLE';
  pillowcase_count?: number;
}

export type OrderWithTransactions = Order & {
  transactions: Transaction[];
  creator?: { name: string } | null;
};

const humanizeCode = (code: string): string =>
  code
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

const cleanText = (value: string): string =>
  value
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const MAX_RECEIPT_ITEM_COUNT = 50;

const sanitizeReceiptItemList = (raw: unknown): ReceiptSatuanItem[] => {
  if (!Array.isArray(raw)) return [];
  const items: ReceiptSatuanItem[] = [];
  for (const entry of raw.slice(0, MAX_RECEIPT_ITEM_COUNT)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? cleanText(rec.id).slice(0, 60) : '';
    const name = typeof rec.name === 'string' ? cleanText(rec.name).slice(0, 120) : '';
    const quantity =
      typeof rec.quantity === 'number' && Number.isFinite(rec.quantity)
        ? Math.round(rec.quantity)
        : 0;
    const unitPrice =
      typeof rec.unit_price === 'number' && Number.isFinite(rec.unit_price)
        ? Math.round(rec.unit_price)
        : 0;
    const subtotal =
      typeof rec.subtotal === 'number' && Number.isFinite(rec.subtotal) && rec.subtotal > 0
        ? Math.round(rec.subtotal)
        : quantity * unitPrice;

    if (!id || !name || quantity <= 0 || unitPrice <= 0) continue;

    const sanitized: ReceiptSatuanItem = {
      id,
      name,
      quantity,
      unit_price: unitPrice,
      subtotal,
    };
    if (rec.size === 'K' || rec.size === 'B' || rec.size === 'J') {
      sanitized.size = rec.size;
    }
    if (rec.sprei_type === 'BIASA' || rec.sprei_type === 'RAMPLE') {
      sanitized.sprei_type = rec.sprei_type;
    }
    if (
      typeof rec.pillowcase_count === 'number' &&
      Number.isFinite(rec.pillowcase_count) &&
      rec.pillowcase_count >= 0
    ) {
      sanitized.pillowcase_count = Math.round(rec.pillowcase_count);
    }
    items.push(sanitized);
  }
  return items;
};

const extractReceiptItems = (
  metadata: Prisma.JsonValue | null | undefined
): { satuan_items: ReceiptSatuanItem[]; dry_clean_items: ReceiptSatuanItem[] } => {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return { satuan_items: [], dry_clean_items: [] };
  }
  const record = metadata as Record<string, unknown>;
  return {
    satuan_items: sanitizeReceiptItemList(record.satuan_items),
    dry_clean_items: sanitizeReceiptItemList(record.dry_clean_items),
  };
};

/**
 * Estimasi tersimpan di order (snapshot SLA saat order dibuat, atau prediksi DS)
 * diutamakan. Order lama tanpa snapshot tetap dihitung dari SLA tabel services;
 * untuk KHUSUS (setrika saja) SLA mengikuti varian setrika yang dipilih.
 */
export const estimateCompletion = (
  order: Pick<Order, 'estimated_completion_at' | 'estimate_source' | 'created_at' | 'laundry_type'> & {
    additional_service?: Order['additional_service'];
  },
  info: ReceiptServiceInfo
): { at: Date | null; source: EstimateSource | null } => {
  if (order.estimated_completion_at) {
    // Sebelum snapshot SLA ada, kolom ini hanya diisi prediksi DS, jadi nilai lama tanpa sumber dianggap MODEL.
    return { at: order.estimated_completion_at, source: order.estimate_source ?? 'MODEL' };
  }
  const hours = resolveSlaHours(order.laundry_type, info.laundry, info.additional, order.additional_service);
  if (!hours) {
    return { at: null, source: null };
  }
  return { at: new Date(order.created_at.getTime() + hours * HOUR_MS), source: 'SLA' };
};

export const buildReceipt = (
  order: OrderWithTransactions,
  info: ReceiptServiceInfo,
  baseUrl: string = PUBLIC_WEB_URL,
  businessName: string = BUSINESS_NAME
) => {
  const amountPaid = order.transactions.reduce((total, t) => total + t.amount, 0);
  const methods = [...new Set(order.transactions.map((t) => t.payment_method))];
  const lastPaidAt = order.transactions.length
    ? order.transactions.reduce((latest, t) => (t.paid_at > latest ? t.paid_at : latest), order.transactions[0].paid_at)
    : null;
  const { satuan_items, dry_clean_items } = extractReceiptItems(order.ai_extracted_metadata);

  return {
    id: order.id,
    order_code: order.order_code,
    tracking_code: order.tracking_code,
    business_name: businessName,
    customer_name: order.customer_name,
    customer_phone_masked: maskPhone(order.customer_phone),
    order_source: order.order_source,
    order_status: order.order_status,
    cashier_name: order.creator?.name ?? null,
    created_at: order.created_at,
    service: {
      clothing_type: order.clothing_type,
      laundry_type: order.laundry_type,
      laundry_type_name: info.laundry?.name ?? humanizeCode(order.laundry_type),
      additional_service: order.additional_service,
      additional_service_name: info.additional?.name ?? humanizeCode(order.additional_service),
      weight_kg: Number(order.weight_kg),
    },
    pricing: {
      price_per_kg: order.price_per_kg,
      kiloan_subtotal: order.kiloan_subtotal,
      additional_fee: order.additional_fee,
      satuan_price: order.satuan_price,
      satuan_items,
      dry_clean_items,
      total_price: order.total_price,
    },
    payment: {
      status: order.payment_status,
      amount_paid: amountPaid,
      amount_due: Math.max(order.total_price - amountPaid, 0),
      methods,
      last_paid_at: lastPaidAt,
    },
    estimated_completion: estimateCompletion(order, info),
    receipt_url: `${baseUrl}/nota/${order.id}`,
  };
};

export type Receipt = ReturnType<typeof buildReceipt>;

const serviceLine = (receipt: Receipt): string => {
  const { service } = receipt;
  const isIroningOnly = service.laundry_type === 'KHUSUS' && IRONING_SERVICES.has(service.additional_service);
  const useAdditionalName =
    isIroningOnly ||
    (service.clothing_type !== 'SATUAN' &&
      isWashOnlyReguler(
        service.laundry_type as Order['laundry_type'],
        service.additional_service as Order['additional_service']
      ));
  const label = useAdditionalName ? service.additional_service_name : service.laundry_type_name;
  const weight = formatWeightKg(service.weight_kg);

  if (service.clothing_type === 'SATUAN') return `Layanan: Cucian satuan (${label})`;
  if (service.clothing_type === 'BIASA_SATUAN') return `Layanan: ${label} (${weight}) + cucian satuan`;
  return `Layanan: ${label} (${weight})`;
};

const paymentLine = (receipt: Receipt): string => {
  const { payment } = receipt;
  const methods = payment.methods.map((m) => PAYMENT_METHOD_LABELS[m]).join(' + ');
  if (payment.status === 'PAID') return `Pembayaran: Lunas (${methods})`;
  if (payment.amount_paid > 0) {
    return `Pembayaran: Dibayar ${formatRupiah(payment.amount_paid)} (${methods}), sisa ${formatRupiah(payment.amount_due)}`;
  }
  return 'Pembayaran: Belum dibayar';
};

/** RECEIVED sengaja tanpa baris status agar teks nota awal tetap sama seperti sebelum lifecycle status ada. */
const statusLine = (receipt: Receipt): string | null => {
  switch (receipt.order_status) {
    case 'PROCESSING':
      return 'Status pesanan: Sedang diproses';
    case 'READY':
      // Order WhatsApp diantar ke pelanggan, sama dengan pemetaan READY di UI kasir.
      return receipt.order_source === 'WHATSAPP' ? 'Status pesanan: Siap diantar' : 'Status pesanan: Siap diambil';
    case 'COMPLETED':
      return 'Status pesanan: Selesai';
    case 'CANCELLED':
      return 'Status pesanan: Dibatalkan';
    default:
      return null;
  }
};

// Estimasi selesai hanya relevan selama cucian belum siap.
const STATUSES_WITH_ESTIMATE: ReadonlySet<OrderStatus> = new Set<OrderStatus>(['RECEIVED', 'PROCESSING']);

const estimateLine = (receipt: Receipt): string =>
  receipt.estimated_completion.at
    ? `Estimasi selesai: ${formatDateTimeId(receipt.estimated_completion.at)}`
    : 'Estimasi selesai: akan dikonfirmasi kasir';

const formatReceiptItemList = (items: ReceiptSatuanItem[]): string =>
  items.map((item) => `${item.quantity}x ${cleanText(item.name)} (${formatRupiah(item.subtotal)})`).join(', ');

/** Teks ringkas untuk wa.me; sengaja tanpa nomor HP, alamat, maupun catatan internal. */
export const buildWhatsAppText = (receipt: Receipt): string => {
  const { service } = receipt;
  const hasExtra =
    service.additional_service !== 'TIDAK_ADA' &&
    !(service.laundry_type === 'KHUSUS' && IRONING_SERVICES.has(service.additional_service)) &&
    !(
      service.clothing_type !== 'SATUAN' &&
      isWashOnlyReguler(
        service.laundry_type as Order['laundry_type'],
        service.additional_service as Order['additional_service']
      )
    );
  const status = statusLine(receipt);

  const lines = [
    `Halo Kak ${cleanText(receipt.customer_name)},`,
    `terima kasih sudah mempercayakan cucian ke ${receipt.business_name}.`,
    '',
    `No. Nota: ${receipt.order_code}`,
    `Kode Lacak: ${receipt.tracking_code}`,
    serviceLine(receipt),
    ...(hasExtra ? [`Tambahan: ${service.additional_service_name}`] : []),
    ...(receipt.pricing.satuan_items.length > 0
      ? [`Rincian satuan: ${formatReceiptItemList(receipt.pricing.satuan_items)}`]
      : []),
    ...(receipt.pricing.dry_clean_items.length > 0
      ? [`Rincian dry clean: ${formatReceiptItemList(receipt.pricing.dry_clean_items)}`]
      : []),
    `Total: ${formatRupiah(receipt.pricing.total_price)}`,
    paymentLine(receipt),
    ...(status ? [status] : []),
    ...(STATUSES_WITH_ESTIMATE.has(receipt.order_status) ? [estimateLine(receipt)] : []),
    '',
    `Nota digital: ${receipt.receipt_url}`,
  ];

  return lines.join('\n');
};

export const buildWaMeUrl = (waNumber: string, text: string): string =>
  `https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`;

export type TrackOrderReference =
  | { kind: 'ORDER_ID'; id: string }
  | { kind: 'TRACKING_CODE'; trackingCode: string };

/**
 * Memvalidasi parameter pelacakan publik: hanya menerima UUID order atau kode lacak 8 karakter JBLXXXXX.
 */
export const resolveTrackReference = (rawCode: string): TrackOrderReference | null => {
  const trimmed = typeof rawCode === 'string' ? rawCode.trim() : '';
  if (!trimmed || trimmed.length > MAX_TRACK_CODE_LENGTH) {
    return null;
  }
  if (UUID_RE.test(trimmed)) {
    return { kind: 'ORDER_ID', id: trimmed.toLowerCase() };
  }
  const trackingCode = normalizeTrackingCode(trimmed);
  return trackingCode ? { kind: 'TRACKING_CODE', trackingCode } : null;
};

/**
 * Menyusun payload pelacakan status publik bebas PII.
 * Pencarian via TRACKING_CODE tidak menyertakan id, receipt_url, nama, nomor HP, alamat, atau catatan.
 */
export const buildPublicOrderTrack = (
  order: OrderWithTransactions,
  info: ReceiptServiceInfo,
  matchedBy: 'TRACKING_CODE' | 'ORDER_ID',
  baseUrl: string = PUBLIC_WEB_URL
) => {
  const amountPaid = order.transactions.reduce((total, t) => total + t.amount, 0);
  const methods = [...new Set(order.transactions.map((t) => t.payment_method))];
  const estimatedCompletion = estimateCompletion(order, info);
  const { satuan_items, dry_clean_items } = extractReceiptItems(order.ai_extracted_metadata);

  const base = {
    matched_by: matchedBy,
    order_code: order.order_code,
    tracking_code: order.tracking_code,
    order_status: order.order_status,
    order_source: order.order_source,
    status_reason: order.status_reason ?? null,
    payment_status: order.payment_status,
    created_at: order.created_at.toISOString(),
    estimated_completion_at: estimatedCompletion.at?.toISOString() ?? null,
    service: {
      clothing_type: order.clothing_type,
      laundry_type: order.laundry_type,
      laundry_type_name: info.laundry?.name ?? humanizeCode(order.laundry_type),
      additional_service: order.additional_service,
      additional_service_name: info.additional?.name ?? humanizeCode(order.additional_service),
      weight_kg: Number(order.weight_kg),
    },
    pricing: {
      price_per_kg: order.price_per_kg,
      kiloan_subtotal: order.kiloan_subtotal,
      additional_fee: order.additional_fee,
      satuan_price: order.satuan_price,
      satuan_items,
      dry_clean_items,
      total_price: order.total_price,
    },
    payment: {
      status: order.payment_status,
      amount_paid: amountPaid,
      amount_due: Math.max(order.total_price - amountPaid, 0),
      methods,
    },
  };

  if (matchedBy === 'ORDER_ID') {
    return {
      ...base,
      id: order.id,
      receipt_url: `${baseUrl}/nota/${order.id}`,
    };
  }

  return base;
};

export type PublicOrderTrack = ReturnType<typeof buildPublicOrderTrack>;

const loadOrderByWhere = async (
  where: Prisma.OrderWhereUniqueInput,
  notFoundMessage: string
): Promise<{ order: OrderWithTransactions; info: ReceiptServiceInfo }> => {
  const order = await prisma.order.findUnique({
    where,
    include: {
      transactions: { orderBy: { paid_at: 'asc' } },
      creator: { select: { name: true } },
    },
  });
  if (!order) {
    throw new AppError(404, notFoundMessage);
  }

  // Nama dibaca tanpa filter is_active agar nota lama tetap terbaca walau tarifnya sudah dinonaktifkan.
  const services = await prisma.service.findMany({
    where: {
      OR: [
        { dimension: 'LAUNDRY_TYPE', code: order.laundry_type },
        { dimension: 'ADDITIONAL_SERVICE', code: order.additional_service },
      ],
    },
    select: { dimension: true, name: true, default_duration_hours: true },
  });

  return {
    order,
    info: {
      laundry: services.find((s) => s.dimension === 'LAUNDRY_TYPE'),
      additional: services.find((s) => s.dimension === 'ADDITIONAL_SERVICE'),
    },
  };
};

export const loadOrder = async (id: string): Promise<{ order: OrderWithTransactions; info: ReceiptServiceInfo }> =>
  loadOrderByWhere({ id }, 'Nota tidak ditemukan. Periksa kembali tautan nota Anda.');

export const trackPublicOrder = async (rawCode: string): Promise<PublicOrderTrack> => {
  const reference = resolveTrackReference(rawCode);
  if (!reference) {
    throw new AppError(
      400,
      'Format kode lacak tidak valid. Gunakan kode lacak 8 karakter (contoh: JBL7K9M2) atau ID pesanan.',
      [{ field: 'code', message: 'Kode lacak harus berformat 8 karakter JBLXXXXX (contoh: JBL7K9M2) atau UUID yang valid.' }]
    );
  }

  const where: Prisma.OrderWhereUniqueInput =
    reference.kind === 'ORDER_ID' ? { id: reference.id } : { tracking_code: reference.trackingCode };
  const { order, info } = await loadOrderByWhere(
    where,
    'Pesanan tidak ditemukan. Periksa kembali kode lacak Anda.'
  );

  return buildPublicOrderTrack(order, info, reference.kind);
};

export const getReceipt = async (id: string): Promise<Receipt> => {
  const { order, info } = await loadOrder(id);
  return buildReceipt(order, info);
};

export const getWhatsAppLink = async (id: string) => {
  const { order, info } = await loadOrder(id);
  const waNumber = toWaNumber(order.customer_phone);
  if (!waNumber) {
    throw new AppError(422, 'Nomor WhatsApp pelanggan tidak dapat dipakai untuk tautan wa.me.', [
      { field: 'customer_phone', message: 'Gunakan format 08xx, 62xx, atau +62xx.' },
    ]);
  }

  const receipt = buildReceipt(order, info);
  const text = buildWhatsAppText(receipt);

  return {
    order_id: order.id,
    order_code: order.order_code,
    tracking_code: order.tracking_code,
    wa_number: waNumber,
    text,
    url: buildWaMeUrl(waNumber, text),
    receipt_url: receipt.receipt_url,
  };
};
