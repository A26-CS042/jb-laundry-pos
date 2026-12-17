import {
  PickupBagType,
  PickupLocationType,
  PickupRequest,
  PickupRequestSource,
  PickupRequestStatus,
  Prisma,
} from '@prisma/client';
import prisma from '../config/prisma';
import AppError from '../utils/appError';
import { businessDateKey, nextOrderCode } from '../utils/orderCode';
import { normalizePhoneLocal } from '../utils/phone';

const PICKUP_CODE_PREFIX = 'PKP';
const MAX_CODE_ATTEMPTS = 10;

const DEFAULT_LOCATION_LABELS: Record<PickupLocationType, string> = {
  POS_WISMA_SANI: 'Pos Wisma Sani',
  OUTLET: 'Antar ke Outlet',
  RUMAH: 'Alamat Rumah',
};

const DEFAULT_BAG_LABELS: Record<PickupBagType, string> = {
  TOTEBAG_JB: 'Totebag JB Laundry',
  KANTONG_PLASTIK: 'Kantong Plastik Sendiri',
  TAS_KAIN_SENDIRI: 'Tas Kain / Goodiebag Sendiri',
  LAINNYA: 'Wadah Lainnya',
};

export interface CreatePickupInput {
  customer_name: string;
  customer_phone: string;
  location_type: PickupLocationType;
  pickup_location: string;
  bag_type: PickupBagType;
  bag_label: string;
  checklist: Array<{ id: string; label: string; quantity: number }>;
  total_pieces?: number;
  detected_satuan: Array<{ itemId: string; name: string; price: number; quantity: number }>;
  note?: string | null;
  ai_tags: Array<{ label: string; variant: 'info' | 'warning' | 'danger'; kind: 'location' | 'warning' | 'urgent' | 'satuan' }>;
  source: PickupRequestSource;
}

export const pickupCodePrefix = (date: Date, timeZone?: string): string =>
  `${PICKUP_CODE_PREFIX}-${businessDateKey(date, timeZone)}-`;

export const pickupCodeUpperBound = (prefix: string): string => {
  const lastCharCode = prefix.charCodeAt(prefix.length - 1);
  return `${prefix.slice(0, -1)}${String.fromCharCode(lastCharCode + 1)}`;
};

const isUniqueOrderCodeConflict = (err: unknown): boolean => {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') {
    return false;
  }
  const target = Array.isArray(err.meta?.target) ? err.meta.target.join(',') : String(err.meta?.target ?? '');
  return target.includes('order_code');
};

export const serializePickupRequest = (row: PickupRequest) => ({
  id: row.id,
  order_code: row.order_code,
  customer_name: row.customer_name,
  customer_phone: row.customer_phone,
  location_type: row.location_type,
  pickup_location: row.pickup_location,
  bag_type: row.bag_type,
  bag_label: row.bag_label,
  checklist: Array.isArray(row.checklist) ? row.checklist : [],
  total_pieces: row.total_pieces,
  detected_satuan: Array.isArray(row.detected_satuan) ? row.detected_satuan : [],
  note: row.note,
  ai_tags: Array.isArray(row.ai_tags) ? row.ai_tags : [],
  status: row.status,
  source: row.source,
  created_at: row.created_at.toISOString(),
  updated_at: row.updated_at.toISOString(),
});

export const createPickupRequest = async (input: CreatePickupInput) => {
  const now = new Date();
  const prefix = pickupCodePrefix(now);
  const upperBound = pickupCodeUpperBound(prefix);

  const normalizedPhone = input.customer_phone ? normalizePhoneLocal(input.customer_phone) : '';
  const resolvedLocation =
    input.pickup_location.trim() || DEFAULT_LOCATION_LABELS[input.location_type] || 'Pos Wisma Sani';
  const resolvedBagLabel = input.bag_label.trim() || DEFAULT_BAG_LABELS[input.bag_type] || 'Totebag JB Laundry';
  const computedPieces = input.checklist.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const totalPieces = typeof input.total_pieces === 'number' ? input.total_pieces : computedPieces;

  for (let attempt = 1; attempt <= MAX_CODE_ATTEMPTS; attempt += 1) {
    const latestRows = await prisma.$queryRaw<Array<{ order_code: string }>>(Prisma.sql`
      SELECT order_code
      FROM pickup_requests
      WHERE order_code >= ${prefix}
        AND order_code < ${upperBound}
      ORDER BY LENGTH(order_code) DESC, order_code DESC
      LIMIT 1
    `);

    const nextCode = nextOrderCode(prefix, latestRows[0]?.order_code ?? null);

    try {
      const created = await prisma.pickupRequest.create({
        data: {
          order_code: nextCode,
          customer_name: input.customer_name.trim(),
          customer_phone: normalizedPhone,
          location_type: input.location_type,
          pickup_location: resolvedLocation,
          bag_type: input.bag_type,
          bag_label: resolvedBagLabel,
          checklist: input.checklist as unknown as Prisma.InputJsonValue,
          total_pieces: totalPieces,
          detected_satuan: input.detected_satuan as unknown as Prisma.InputJsonValue,
          note: (input.note ?? '').trim(),
          ai_tags: input.ai_tags as unknown as Prisma.InputJsonValue,
          status: PickupRequestStatus.MENUNGGU_JEMPUT,
          source: input.source,
          created_at: now,
        },
      });
      return serializePickupRequest(created);
    } catch (err: unknown) {
      if (isUniqueOrderCodeConflict(err) && attempt < MAX_CODE_ATTEMPTS) {
        continue;
      }
      throw err;
    }
  }

  throw new AppError(409, 'Gagal membuat kode antrean pick-up unik. Silakan coba kirim ulang.');
};

export const listPickupRequests = async (status?: PickupRequestStatus) => {
  const rows = await prisma.pickupRequest.findMany({
    where: status ? { status } : undefined,
    orderBy: [{ created_at: 'desc' }, { order_code: 'desc' }],
    take: 200,
  });
  return rows.map(serializePickupRequest);
};

export const updatePickupRequestStatus = async (id: string, status: PickupRequestStatus) => {
  const existing = await prisma.pickupRequest.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    throw new AppError(404, 'Permintaan pick-up tidak ditemukan atau sudah selesai diproses.');
  }

  const updated = await prisma.pickupRequest.update({
    where: { id },
    data: { status },
  });
  return serializePickupRequest(updated);
};

export const deletePickupRequest = async (id: string): Promise<void> => {
  const existing = await prisma.pickupRequest.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    throw new AppError(404, 'Permintaan pick-up tidak ditemukan atau sudah dihapus.');
  }

  await prisma.pickupRequest.delete({ where: { id } });
};
