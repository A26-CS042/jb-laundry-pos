import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Plus,
  RefreshCw,
  Search,
  Send,
  Store,
  Truck,
  X,
} from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { Badge, BadgeVariant } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { OrderRecord, UiOrderStatus } from '../types/pos';
import { formatRupiah, toWhatsAppLink } from '../utils/format';

type StatusTab = 'ALL' | 'RECEIVED' | 'WASHING' | 'IRONING' | 'READY' | 'COMPLETED';
type PaymentFilter = 'ALL' | 'PAID' | 'UNPAID';

const PAGE_SIZE = 8;

const STATUS_BADGE_MAP: Record<UiOrderStatus, { label: string; variant: BadgeVariant }> = {
  RECEIVED: { label: 'Diterima', variant: 'neutral' },
  WASHING: { label: 'Dicuci', variant: 'warning' },
  IRONING: { label: 'Disetrika', variant: 'warning' },
  READY_PICKUP: { label: 'Siap Ambil', variant: 'info' },
  READY_DELIVERY: { label: 'Siap Antar', variant: 'info' },
  COMPLETED: { label: 'Selesai', variant: 'success' },
};

const MODAL_STATUS_OPTIONS: Array<{ value: UiOrderStatus; label: string }> = [
  { value: 'RECEIVED', label: 'Diterima' },
  { value: 'WASHING', label: 'Dicuci' },
  { value: 'IRONING', label: 'Disetrika' },
  { value: 'READY_PICKUP', label: 'Siap Ambil/Antar' },
  { value: 'COMPLETED', label: 'Selesai' },
];

export function OrdersPage(): JSX.Element {
  const [searchParams] = useSearchParams();
  const { orders, updateOrderStatus, markOrderPaid, pushToast } = useApp();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>(() =>
    searchParams.get('payment') === 'UNPAID' ? 'UNPAID' : 'ALL'
  );
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');
  const [page, setPage] = useState<number>(1);

  // Modal Ubah Status
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const [modalStatus, setModalStatus] = useState<UiOrderStatus>('READY_PICKUP');
  const [sendReadyWa, setSendReadyWa] = useState<boolean>(true);
  const [markPaidInModal, setMarkPaidInModal] = useState<boolean>(false);

  const unpaidCount = useMemo(
    () => orders.filter((o) => o.paymentStatus === 'UNPAID').length,
    [orders]
  );

  const countsByStatus = useMemo(
    () => ({
      ALL: orders.length,
      RECEIVED: orders.filter((o) => o.status === 'RECEIVED').length,
      WASHING: orders.filter((o) => o.status === 'WASHING').length,
      IRONING: orders.filter((o) => o.status === 'IRONING').length,
      READY: orders.filter((o) => o.status === 'READY_PICKUP' || o.status === 'READY_DELIVERY').length,
      COMPLETED: orders.filter((o) => o.status === 'COMPLETED').length,
    }),
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (paymentFilter === 'PAID' && order.paymentStatus !== 'PAID') return false;
      if (paymentFilter === 'UNPAID' && order.paymentStatus !== 'UNPAID') return false;

      if (statusTab === 'RECEIVED' && order.status !== 'RECEIVED') return false;
      if (statusTab === 'WASHING' && order.status !== 'WASHING') return false;
      if (statusTab === 'IRONING' && order.status !== 'IRONING') return false;
      if (
        statusTab === 'READY' &&
        order.status !== 'READY_PICKUP' &&
        order.status !== 'READY_DELIVERY'
      ) {
        return false;
      }
      if (statusTab === 'COMPLETED' && order.status !== 'COMPLETED') return false;

      if (q) {
        const hay = `${order.orderCode} ${order.customerName} ${order.serviceSummary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, paymentFilter, statusTab, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedOrders = filteredOrders.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openStatusModal = (order: OrderRecord): void => {
    setEditingOrder(order);
    setModalStatus(
      order.status === 'READY_DELIVERY' ? 'READY_PICKUP' : order.status
    );
    setSendReadyWa(true);
    setMarkPaidInModal(order.paymentStatus === 'PAID');
  };

  const handleSaveStatusModal = (): void => {
    if (!editingOrder) return;

    const finalStatus: UiOrderStatus =
      modalStatus === 'READY_PICKUP' && editingOrder.orderSource === 'WHATSAPP'
        ? 'READY_DELIVERY'
        : modalStatus;

    updateOrderStatus(editingOrder.id, finalStatus);

    if (markPaidInModal && editingOrder.paymentStatus === 'UNPAID') {
      markOrderPaid(editingOrder.id, 'CASH');
    }

    if (sendReadyWa && (finalStatus === 'READY_PICKUP' || finalStatus === 'READY_DELIVERY')) {
      const msg = `Halo Kak ${editingOrder.customerName}, cucian Anda dengan nota #${editingOrder.orderCode} sudah ${
        finalStatus === 'READY_DELIVERY' ? 'siap diantar' : 'siap diambil di JB Laundry'
      }. Total tagihan: ${formatRupiah(editingOrder.totalPrice)}. Terima kasih!`;
      window.open(toWhatsAppLink(editingOrder.customerPhone, msg), '_blank', 'noopener,noreferrer');
    }

    pushToast(
      'success',
      `Status #${editingOrder.orderCode} diperbarui`,
      `Status cucian sekarang: ${STATUS_BADGE_MAP[finalStatus].label}.`
    );
    setEditingOrder(null);
  };

  const buildQuickWaUrl = (order: OrderRecord): string => {
    const receiptLink = `${window.location.origin}/nota/${order.id}`;
    const msg = `Halo Kak ${order.customerName},\nBerikut informasi nota JB Laundry #${order.orderCode}:\nLayanan: ${order.serviceSummary}\nTotal: ${formatRupiah(
      order.totalPrice
    )} (${order.paymentStatus === 'PAID' ? 'Lunas' : 'Belum Lunas'})\nStatus: ${
      STATUS_BADGE_MAP[order.status].label
    }\nNota digital: ${receiptLink}`;
    return toWhatsAppLink(order.customerPhone, msg);
  };

  return (
    <AppShell
      pageTitle="Daftar Pesanan"
      pageSubtitle={`${orders.length} pesanan aktif dan selesai dalam 7 hari terakhir`}
      headerRight={
        <Link
          to="/kasir"
          className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-lg bg-brand-600 text-white hover:bg-brand-800 font-semibold text-[15px] transition-all active:scale-[0.98]"
        >
          <Plus className="w-4 h-4" />
          <span>Transaksi Baru</span>
        </Link>
      }
      mobileHeaderRight={
        <Link
          to="/kasir"
          aria-label="Transaksi Baru"
          className="w-9 h-9 rounded-lg bg-brand-600 text-white flex items-center justify-center"
        >
          <Plus className="w-4 h-4" />
        </Link>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Filter Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex-1 max-w-md">
            <Input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nomor nota atau nama pelanggan"
              leadingIcon={<Search className="w-4 h-4" />}
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium text-slate-500 mr-1">Pembayaran:</span>
            <button
              type="button"
              onClick={() => {
                setPaymentFilter('ALL');
                setPage(1);
              }}
              className={cn(
                'h-9 px-3.5 rounded-full border text-[13px] font-semibold transition-all',
                paymentFilter === 'ALL'
                  ? 'bg-brand-600 border-brand-600 text-white'
                  : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
              )}
            >
              Semua
            </button>
            <button
              type="button"
              onClick={() => {
                setPaymentFilter('PAID');
                setPage(1);
              }}
              className={cn(
                'h-9 px-3.5 rounded-full border text-[13px] font-semibold transition-all',
                paymentFilter === 'PAID'
                  ? 'bg-brand-600 border-brand-600 text-white'
                  : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
              )}
            >
              Lunas
            </button>
            <button
              type="button"
              onClick={() => {
                setPaymentFilter('UNPAID');
                setPage(1);
              }}
              className={cn(
                'h-9 px-3.5 rounded-full border text-[13px] font-semibold tabular-nums transition-all',
                paymentFilter === 'UNPAID'
                  ? 'bg-brand-600 border-brand-600 text-white'
                  : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
              )}
            >
              Belum Lunas · {unpaidCount}
            </button>

            <span className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 ml-auto lg:ml-2">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span>7 Hari Terakhir</span>
            </span>
          </div>
        </div>

        {/* Kartu Tabel Pesanan */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Underline Status Tabs */}
          <div className="px-4 sm:px-5 border-b border-slate-200 flex items-center gap-5 overflow-x-auto">
            {(
              [
                { key: 'ALL', label: 'Semua', count: countsByStatus.ALL },
                { key: 'RECEIVED', label: 'Diterima', count: countsByStatus.RECEIVED },
                { key: 'WASHING', label: 'Dicuci', count: countsByStatus.WASHING },
                { key: 'IRONING', label: 'Disetrika', count: countsByStatus.IRONING },
                { key: 'READY', label: 'Siap Ambil/Antar', count: countsByStatus.READY },
                { key: 'COMPLETED', label: 'Selesai', count: countsByStatus.COMPLETED },
              ] as const
            ).map((tab) => {
              const active = statusTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setStatusTab(tab.key);
                    setPage(1);
                  }}
                  className={cn(
                    'py-3.5 border-b-2 inline-flex items-center gap-2 text-sm whitespace-nowrap transition-colors',
                    active
                      ? 'border-brand-600 text-brand-600 font-semibold'
                      : 'border-transparent text-slate-600 font-medium hover:text-slate-900'
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums',
                      active ? 'bg-brand-100 text-brand-800' : 'bg-slate-100 text-slate-600'
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Tabel Desktop */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-5">No. Nota · Estimasi</th>
                  <th className="py-3 px-4">Pelanggan</th>
                  <th className="py-3 px-4">Layanan</th>
                  <th className="py-3 px-4">Status cucian · Bayar</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-5 text-right">Aksi cepat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginatedOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Tidak ada pesanan yang cocok dengan filter saat ini.
                    </td>
                  </tr>
                ) : (
                  paginatedOrders.map((order) => {
                    const statusBadge = STATUS_BADGE_MAP[order.status];
                    return (
                      <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-5 align-top">
                          <p className="font-semibold text-slate-900 tabular-nums">
                            #{order.orderCode}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">{order.estimateShortLabel}</p>
                        </td>

                        <td className="py-3.5 px-4 align-top">
                          <p className="font-semibold text-slate-900">{order.customerName}</p>
                          <p
                            className={cn(
                              'inline-flex items-center gap-1 text-xs mt-0.5',
                              order.orderSource === 'WHATSAPP'
                                ? 'text-sky-700 font-medium'
                                : 'text-slate-500'
                            )}
                          >
                            {order.orderSource === 'WHATSAPP' ? (
                              <>
                                <Truck className="w-3.5 h-3.5" />
                                <span>Antar-Jemput</span>
                              </>
                            ) : (
                              <>
                                <Store className="w-3.5 h-3.5" />
                                <span>Walk-in</span>
                              </>
                            )}
                          </p>
                        </td>

                        <td className="py-3.5 px-4 align-top text-slate-600 max-w-[210px]">
                          {order.serviceSummary}
                        </td>

                        <td className="py-3.5 px-4 align-top">
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                            <Badge variant={order.paymentStatus === 'PAID' ? 'success' : 'warning'}>
                              {order.paymentStatus === 'PAID' ? 'Lunas' : 'Belum Lunas'}
                            </Badge>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatRupiah(order.totalPrice)}
                        </td>

                        <td className="py-3.5 px-5 align-top">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => openStatusModal(order)}
                            >
                              <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
                              <span>Ubah Status</span>
                            </Button>

                            <a
                              href={buildQuickWaUrl(order)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-green-600 bg-white text-green-700 hover:bg-green-50 text-[13px] font-semibold transition-all"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Kirim WA</span>
                            </a>

                            <Link
                              to={`/nota/${order.id}`}
                              className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 text-[13px] font-semibold transition-all"
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-500" />
                              <span>Lihat Nota</span>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* List Mobile */}
          <div className="md:hidden divide-y divide-slate-200">
            {paginatedOrders.map((order) => {
              const statusBadge = STATUS_BADGE_MAP[order.status];
              return (
                <div key={order.id} className="p-4 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900 tabular-nums">
                        #{order.orderCode}
                      </p>
                      <p className="text-sm font-semibold text-slate-800 mt-0.5">
                        {order.customerName}
                      </p>
                      <p className="text-xs text-slate-500">{order.serviceSummary}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-bold text-slate-900 tabular-nums">
                        {formatRupiah(order.totalPrice)}
                      </p>
                      <div className="flex items-center justify-end gap-1 mt-1">
                        <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                        <Badge variant={order.paymentStatus === 'PAID' ? 'success' : 'warning'}>
                          {order.paymentStatus === 'PAID' ? 'Lunas' : 'Belum'}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <Button variant="secondary" size="sm" onClick={() => openStatusModal(order)}>
                      Status
                    </Button>
                    <a
                      href={buildQuickWaUrl(order)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1 h-9 px-2 rounded-lg border border-green-600 text-green-700 text-xs font-semibold"
                    >
                      Kirim WA
                    </a>
                    <Link
                      to={`/nota/${order.id}`}
                      className="inline-flex items-center justify-center gap-1 h-9 px-2 rounded-lg border border-slate-300 text-slate-800 text-xs font-semibold"
                    >
                      Lihat Nota
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer Pagination */}
          <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap text-xs text-slate-500">
            <span className="tabular-nums">
              Menampilkan {paginatedOrders.length} dari {filteredOrders.length} pesanan
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="w-8 h-8 rounded-lg border border-slate-300 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setPage(num)}
                  className={cn(
                    'w-8 h-8 rounded-lg text-xs font-semibold tabular-nums transition-colors',
                    num === safePage
                      ? 'bg-brand-600 text-white'
                      : 'border border-slate-300 text-slate-700 hover:bg-slate-50'
                  )}
                >
                  {num}
                </button>
              ))}
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="w-8 h-8 rounded-lg border border-slate-300 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Ubah Status */}
      {editingOrder && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900 tabular-nums">
                Ubah status · #{editingOrder.orderCode}
              </h3>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {MODAL_STATUS_OPTIONS.map((opt) => {
                const active = modalStatus === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setModalStatus(opt.value)}
                    className={cn(
                      'h-9 px-3.5 rounded-full border text-[13px] font-semibold inline-flex items-center gap-1.5 transition-all',
                      active
                        ? 'bg-brand-600 border-brand-600 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    )}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2.5">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={sendReadyWa}
                  onChange={(e) => setSendReadyWa(e.target.checked)}
                  className="sr-only"
                />
                <span
                  className={cn(
                    'w-5 h-5 rounded-[5px] flex items-center justify-center shrink-0',
                    sendReadyWa
                      ? 'bg-brand-600 border-2 border-brand-600 text-white'
                      : 'bg-white border-2 border-slate-300'
                  )}
                >
                  {sendReadyWa && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                </span>
                <span className="text-sm text-slate-700">
                  Kirim info &quot;Siap Diambil&quot; ke WhatsApp pelanggan
                </span>
              </label>

              {editingOrder.paymentStatus === 'UNPAID' && (
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={markPaidInModal}
                    onChange={(e) => setMarkPaidInModal(e.target.checked)}
                    className="sr-only"
                  />
                  <span
                    className={cn(
                      'w-5 h-5 rounded-[5px] flex items-center justify-center shrink-0',
                      markPaidInModal
                        ? 'bg-green-700 border-2 border-green-700 text-white'
                        : 'bg-white border-2 border-slate-300'
                    )}
                  >
                    {markPaidInModal && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                  </span>
                  <span className="text-sm font-medium text-slate-700">
                    Sekaligus tandai Lunas ({formatRupiah(editingOrder.totalPrice)})
                  </span>
                </label>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button variant="secondary" size="md" onClick={() => setEditingOrder(null)}>
                Batal
              </Button>
              <Button variant="primary" size="md" onClick={handleSaveStatusModal}>
                Simpan Status
              </Button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default OrdersPage;
