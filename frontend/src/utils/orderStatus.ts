import { BackendOrderStatus, OrderRecord, UiOrderStatus } from '../types/pos';

export type StatusTone = 'neutral' | 'progress' | 'ready' | 'done' | 'warning' | 'danger';

export interface StatusMeta {
  label: string;
  tone: StatusTone;
}

export function toBackendStatus(order: Pick<OrderRecord, 'backendStatus' | 'status'>): BackendOrderStatus {
  if (order.backendStatus) return order.backendStatus;
  if (order.status === 'WASHING' || order.status === 'IRONING') return 'PROCESSING';
  if (order.status === 'READY_PICKUP' || order.status === 'READY_DELIVERY') return 'READY';
  if (order.status === 'COMPLETED') return 'COMPLETED';
  if (order.status === 'CANCELLED') return 'CANCELLED';
  return 'RECEIVED';
}

export function uiStatusMeta(status: UiOrderStatus): StatusMeta {
  switch (status) {
    case 'RECEIVED':
      return { label: 'Diterima', tone: 'neutral' };
    case 'WASHING':
      return { label: 'Sedang Dicuci', tone: 'progress' };
    case 'IRONING':
      return { label: 'Sedang Disetrika', tone: 'progress' };
    case 'READY_PICKUP':
      return { label: 'Siap Diambil', tone: 'ready' };
    case 'READY_DELIVERY':
      return { label: 'Siap Diantar', tone: 'ready' };
    case 'CANCELLED':
      return { label: 'Dibatalkan', tone: 'danger' };
    default:
      return { label: 'Selesai', tone: 'done' };
  }
}

/** Label status versi backend; READY dibedakan ambil/antar dari sumber pesanan (walk-in vs WhatsApp). */
export function backendStatusMeta(status: BackendOrderStatus, orderSource?: OrderRecord['orderSource']): StatusMeta {
  switch (status) {
    case 'RECEIVED':
      return { label: 'Diterima', tone: 'neutral' };
    case 'PROCESSING':
      return { label: 'Sedang Dicuci', tone: 'progress' };
    case 'READY':
      return { label: orderSource === 'WHATSAPP' ? 'Siap Diantar' : 'Siap Diambil', tone: 'ready' };
    case 'COMPLETED':
      return { label: 'Selesai', tone: 'done' };
    default:
      return { label: 'Dibatalkan', tone: 'danger' };
  }
}
