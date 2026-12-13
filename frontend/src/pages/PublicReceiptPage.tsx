import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Download, RefreshCw, Send } from 'lucide-react';
import { Badge, BadgeVariant } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { OrderRecord, UiOrderStatus } from '../types/pos';
import {
  formatCompletionEstimate,
  formatIndonesianDateInfo,
  formatRupiah,
  formatWeightId,
  getPaymentMethodLabel,
  toWhatsAppLink,
} from '../utils/format';
import { fetchPublicReceipt } from '../services/posApi';
import {
  OUTLET_ADDRESS,
  OUTLET_HOURS,
  OUTLET_WA_DISPLAY,
  OUTLET_WA_PHONE,
} from '../config/outlet';

function getReceiptSteps(orderSource: OrderRecord['orderSource']): readonly string[] {
  return [
    'Diterima',
    'Sedang Dicuci',
    orderSource === 'WHATSAPP' ? 'Siap Diantar' : 'Siap Diambil',
    'Selesai',
  ];
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getStatusBadgeMeta(status: UiOrderStatus): { label: string; variant: BadgeVariant } {
  if (status === 'RECEIVED') return { label: 'Diterima', variant: 'neutral' };
  if (status === 'WASHING') return { label: 'Sedang Dicuci', variant: 'warning' };
  if (status === 'IRONING') return { label: 'Sedang Disetrika', variant: 'warning' };
  if (status === 'READY_PICKUP') return { label: 'Siap Diambil', variant: 'info' };
  if (status === 'READY_DELIVERY') return { label: 'Siap Diantar', variant: 'info' };
  if (status === 'CANCELLED') return { label: 'Dibatalkan', variant: 'danger' };
  return { label: 'Selesai', variant: 'success' };
}

function getActiveStepIndex(status: UiOrderStatus): number {
  if (status === 'CANCELLED') return -1;
  if (status === 'RECEIVED') return 0;
  if (status === 'WASHING' || status === 'IRONING') return 1;
  if (status === 'READY_PICKUP' || status === 'READY_DELIVERY') return 2;
  return 4;
}

export function PublicReceiptPage(): JSX.Element {
  const { orderId } = useParams<{ orderId?: string }>();
  const { isAuthenticated, orders } = useApp();

  const localMatch = orderId
    ? orders.find((o) => o.id === orderId || o.orderCode === orderId) || null
    : null;
  const lookupUuid =
    orderId && UUID_RE.test(orderId)
      ? orderId
      : localMatch?.id && UUID_RE.test(localMatch.id)
      ? localMatch.id
      : null;

  const [order, setOrder] = useState<OrderRecord | null>(localMatch);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(lookupUuid && !localMatch));
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [notFound, setNotFound] = useState<boolean>(false);
  const hasRemoteLoadedRef = useRef<boolean>(false);
  const loadedLookupIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (loadedLookupIdRef.current !== lookupUuid) {
      hasRemoteLoadedRef.current = false;
      loadedLookupIdRef.current = lookupUuid;
    }
  }, [lookupUuid]);

  useEffect(() => {
    if (localMatch && !hasRemoteLoadedRef.current) {
      setOrder(localMatch);
    }
  }, [localMatch]);

  const applyRemoteReceipt = useCallback((remote: NonNullable<Awaited<ReturnType<typeof fetchPublicReceipt>>>) => {
    const created = new Date(remote.created_at);
    const dateInfo = formatIndonesianDateInfo(created);
    const est = remote.estimated_completion.at
      ? formatCompletionEstimate(new Date(remote.estimated_completion.at), 0)
      : { dateLabel: '-', timeLabel: '-', windowRange: '-' };

    let mappedStatus: UiOrderStatus = 'RECEIVED';
    if (remote.order_status === 'PROCESSING') mappedStatus = 'WASHING';
    else if (remote.order_status === 'READY')
      mappedStatus = remote.order_source === 'WHATSAPP' ? 'READY_DELIVERY' : 'READY_PICKUP';
    else if (remote.order_status === 'COMPLETED') mappedStatus = 'COMPLETED';
    else if (remote.order_status === 'CANCELLED') mappedStatus = 'CANCELLED';

    const serviceSummary =
      remote.service.clothing_type === 'SATUAN'
        ? 'Satuan · Sesuai rincian nota'
        : `${remote.service.laundry_type_name} · ${formatWeightId(remote.service.weight_kg)} kg`;

    hasRemoteLoadedRef.current = true;
    setOrder((prev) => ({
      id: remote.id,
      orderCode: remote.order_code,
      customerName: remote.customer_name,
      customerPhone: prev?.customerPhone || remote.customer_phone_masked || OUTLET_WA_PHONE,
      orderSource: remote.order_source,
      serviceSummary,
      serviceTab: remote.service.clothing_type === 'SATUAN' ? 'SATUAN' : 'KILOAN',
      washModeLabel: remote.service.laundry_type_name,
      packageLabel: remote.service.laundry_type,
      weightKg: remote.service.weight_kg,
      pricePerKg: remote.pricing.price_per_kg,
      rawKiloanPrice: remote.pricing.kiloan_subtotal,
      additionalFee: remote.pricing.additional_fee,
      customSatuanPrice: remote.pricing.satuan_price,
      selectedSatuan: prev?.selectedSatuan ?? [],
      customDryCleanPrice: prev?.customDryCleanPrice ?? 0,
      selectedDryClean: prev?.selectedDryClean ?? [],
      subtotalRaw: remote.pricing.total_price,
      roundingDelta: 0,
      totalPrice: remote.pricing.total_price,
      paymentStatus: remote.payment.status,
      paymentMethod:
        (remote.payment.methods?.[0] as OrderRecord['paymentMethod']) ??
        prev?.paymentMethod ??
        null,
      amountPaid: remote.payment.amount_paid,
      amountDue: remote.payment.amount_due,
      cashReceived: prev?.cashReceived ?? remote.payment.amount_paid,
      changeAmount: prev?.changeAmount ?? 0,
      status: mappedStatus,
      statusReason: remote.status_reason ?? null,
      estimateSource: remote.estimated_completion.source ?? null,
      createdAtLabel: `${dateInfo.shortDate} · ${dateInfo.timeWib.replace(' WIB', '')}`,
      estimateDateLabel: est.dateLabel,
      estimateTimeLabel: est.timeLabel,
      estimateShortLabel: est.dateLabel.split(', ')[1] || est.dateLabel,
      cashierName: prev?.cashierName || 'Kasir JB Laundry',
      notes: prev?.notes || '',
    }));
  }, []);

  const refreshReceipt = useCallback(async () => {
    if (!lookupUuid) return;
    setIsRefreshing(true);
    try {
      const remote = await fetchPublicReceipt(lookupUuid);
      if (remote) {
        applyRemoteReceipt(remote);
      }
    } finally {
      setIsRefreshing(false);
    }
  }, [lookupUuid, applyRemoteReceipt]);

  useEffect(() => {
    if (!lookupUuid) {
      setIsLoading(false);
      setNotFound(!localMatch);
      return;
    }
    let active = true;
    setIsLoading(!localMatch);
    setNotFound(false);
    fetchPublicReceipt(lookupUuid)
      .then((remote) => {
        if (!active) return;
        if (!remote) {
          if (!localMatch) setNotFound(true);
          return;
        }
        applyRemoteReceipt(remote);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [lookupUuid, localMatch, applyRemoteReceipt]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 text-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-brand-600 text-white flex items-center justify-center font-extrabold text-base animate-pulse">
          JB
        </div>
        <p className="text-sm font-semibold text-slate-700">Memuat nota digital...</p>
      </div>
    );
  }

  if (notFound || !order) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 text-center gap-4">
        <div className="max-w-sm bg-white border border-slate-200 rounded-2xl p-6 space-y-3 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">Nota Digital Tidak Ditemukan</h1>
          <p className="text-xs text-slate-600 leading-[18px]">
            {isAuthenticated
              ? 'Pastikan tautan nota yang dibuka benar, atau kembali ke Daftar Pesanan untuk memilih pesanan.'
              : 'Pastikan tautan nota yang dibuka benar, atau kembali ke halaman utama untuk melacak status cucian.'}
          </p>
          <Link
            to={isAuthenticated ? '/pesanan' : '/'}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-800"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isAuthenticated ? 'Kembali ke Daftar Pesanan' : 'Kembali ke Halaman Utama'}</span>
          </Link>
        </div>
      </div>
    );
  }

  const statusMeta = getStatusBadgeMeta(order.status);
  const activeStepIndex = getActiveStepIndex(order.status);

  const shareText = `Nota Digital JB Laundry\nNo. Nota: #${order.orderCode}\nPelanggan: ${
    order.customerName
  }\nTotal: ${formatRupiah(order.totalPrice)} (${
    order.paymentStatus === 'PAID' ? 'Lunas' : 'Belum Lunas'
  })\nEstimasi selesai: ${order.estimateDateLabel} ${order.estimateTimeLabel}\nTautan: ${
    window.location.href
  }`;

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-[540px] mx-auto flex flex-col gap-4">
        {/* Back button (hidden saat print) */}
        <div className="no-print flex items-center justify-between gap-2 flex-wrap">
          <Link
            to={isAuthenticated ? '/pesanan' : '/'}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-brand-600 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isAuthenticated ? 'Kembali ke Daftar Pesanan' : 'Kembali ke Beranda'}</span>
          </Link>
          <div className="flex items-center gap-3">
            {lookupUuid && (
              <button
                type="button"
                disabled={isRefreshing}
                onClick={() => void refreshReceipt()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-brand-600 disabled:opacity-60"
              >
                <RefreshCw className={cn('w-3.5 h-3.5', isRefreshing && 'animate-spin')} />
                <span>Perbarui Status</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Nota</span>
            </button>
          </div>
        </div>

        {/* Header Outlet */}
        <header className="text-center flex flex-col items-center gap-2 pt-1">
          <div className="w-11 h-11 rounded-xl bg-brand-600 text-white flex items-center justify-center font-extrabold text-base">
            JB
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">JB Laundry — Java Brothers</h1>
            <p className="text-xs text-slate-500 leading-[18px]">
              Laundry kiloan &amp; satuan · {OUTLET_ADDRESS}
            </p>
            <p className="text-xs text-slate-500 leading-[18px]">
              WhatsApp outlet {OUTLET_WA_DISPLAY} · {OUTLET_HOURS}
            </p>
          </div>
        </header>

        {/* Kartu Nota Digital */}
        <article className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
          {/* Header Nota */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500">Nota digital</p>
              <h2 className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                #{order.orderCode}
              </h2>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
              <Badge variant={order.paymentStatus === 'PAID' ? 'success' : 'warning'}>
                {order.paymentStatus === 'PAID' ? 'Lunas' : 'Belum Lunas'}
              </Badge>
            </div>
          </div>

          {/* Status Pesanan 4 Tahap (selaras Daftar Pesanan & Backend) */}
          {order.status === 'CANCELLED' ? (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              Pesanan dibatalkan
              {order.statusReason ? `: ${order.statusReason}` : '.'}
            </p>
          ) : (
            <div
              aria-label="Progres status pesanan"
              className="grid grid-cols-4 gap-1 pt-0.5"
            >
              {getReceiptSteps(order.orderSource).map((stepLabel, idx) => {
                const isCompleted = idx < activeStepIndex;
                const isActive = idx === activeStepIndex;
                return (
                  <div key={stepLabel} className="flex flex-col items-center gap-1.5 text-center">
                    <div
                      className={cn(
                        'w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors',
                        isCompleted
                          ? 'bg-brand-600 text-white'
                          : isActive
                          ? 'bg-brand-100 border-2 border-brand-600'
                          : 'bg-white border-[1.5px] border-slate-300'
                      )}
                    >
                      {isCompleted && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                    </div>
                    <span
                      className={cn(
                        'text-[11px] leading-[15px]',
                        isActive
                          ? 'font-bold text-brand-600'
                          : isCompleted
                          ? 'font-medium text-slate-600'
                          : 'font-normal text-slate-400'
                      )}
                    >
                      {stepLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="h-px bg-slate-200" />

          {/* Metadata 2 Kolom */}
          <div className="grid grid-cols-2 gap-y-3.5 gap-x-4 text-sm">
            <div>
              <p className="text-xs text-slate-500">No. Nota</p>
              <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                #{order.orderCode}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Pelanggan</p>
              <p className="font-semibold text-slate-900 mt-0.5">{order.customerName}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Tanggal masuk</p>
              <p className="font-semibold text-slate-900 mt-0.5">{order.createdAtLabel}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Estimasi selesai</p>
              <p className="font-semibold text-slate-900 mt-0.5">
                {order.estimateDateLabel} ·{' '}
                {order.estimateTimeLabel.replace('pukul ', '').replace(' WIB', '')}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Kasir</p>
              <p className="font-semibold text-slate-900 mt-0.5">{order.cashierName}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Pembayaran</p>
              <p className="font-semibold text-slate-900 mt-0.5">
                {getPaymentMethodLabel(order.paymentMethod)}
              </p>
            </div>
          </div>

          <div className="h-px bg-slate-200" />

          {/* Rincian Biaya */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Rincian</span>
              <span>Jumlah</span>
            </div>

            {order.weightKg > 0 && (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Kiloan · {order.washModeLabel}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {order.packageLabel} · {formatWeightId(order.weightKg)} kg ×{' '}
                    {formatRupiah(order.pricePerKg)}
                  </p>
                </div>
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(order.rawKiloanPrice)}
                </p>
              </div>
            )}

            {(order.additionalFee ?? 0) > 0 && (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Treatment Noda / Khusus
                  </p>
                  <p className="text-xs text-slate-500">Biaya flat per nota</p>
                </div>
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(order.additionalFee ?? 0)}
                </p>
              </div>
            )}

            {order.selectedSatuan.map((entry) => (
              <div key={entry.item.id} className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Satuan · {entry.item.name}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {entry.quantity} × {formatRupiah(entry.item.price)}
                  </p>
                </div>
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(entry.subtotal)}
                </p>
              </div>
            ))}

            {(order.customSatuanPrice ?? 0) > 0 && (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Item Satuan Lainnya
                  </p>
                  <p className="text-xs text-slate-500">Input nominal manual</p>
                </div>
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(order.customSatuanPrice ?? 0)}
                </p>
              </div>
            )}

            {order.selectedDryClean?.map((entry) => (
              <div key={`dc-${entry.item.id}`} className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Dry Clean · {entry.item.name}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {entry.quantity} × {formatRupiah(entry.item.price)}
                  </p>
                </div>
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(entry.subtotal)}
                </p>
              </div>
            ))}

            {(order.customDryCleanPrice ?? 0) > 0 && (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Dry Clean Lainnya
                  </p>
                  <p className="text-xs text-slate-500">Input nominal manual</p>
                </div>
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(order.customDryCleanPrice ?? 0)}
                </p>
              </div>
            )}

            <div className="border-t border-dashed border-slate-300 my-1" />

            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatRupiah(order.subtotalRaw)}</span>
            </div>

            {order.roundingDelta !== 0 && (
              <div className="flex items-center justify-between text-sm text-slate-600">
                <span>Pembulatan</span>
                <span className="tabular-nums">{formatRupiah(order.roundingDelta)}</span>
              </div>
            )}

            {/* Total Box */}
            <div className="rounded-xl bg-brand-50 px-4 py-3.5 flex items-center justify-between">
              <span className="text-base font-bold text-slate-900">Total</span>
              <span className="text-[28px] font-bold text-slate-900 tabular-nums">
                {formatRupiah(order.totalPrice)}
              </span>
            </div>

            {order.paymentStatus === 'PAID' &&
              order.paymentMethod === 'CASH' &&
              order.cashReceived > 0 && (
                <div className="space-y-1.5 pt-1 text-sm text-slate-600">
                  <div className="flex items-center justify-between">
                    <span>Dibayar tunai</span>
                    <span className="tabular-nums">{formatRupiah(order.cashReceived)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Kembalian</span>
                    <span className="tabular-nums">{formatRupiah(order.changeAmount)}</span>
                  </div>
                </div>
              )}
          </div>
        </article>

        {/* Ketentuan Pengambilan */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <h3 className="text-sm font-bold text-slate-900">Ketentuan pengambilan</h3>
          <ul className="text-xs text-slate-600 space-y-1 list-disc pl-4 leading-[18px]">
            <li>Tunjukkan nota ini (layar HP atau cetak) saat mengambil cucian.</li>
            <li>Cek cucian di tempat. Keluhan paling lambat 1×24 jam setelah diambil.</li>
            <li>Cucian yang tidak diambil lebih dari 30 hari di luar tanggung jawab kami.</li>
          </ul>
          {order.notes && (
            <p className="text-xs text-slate-500 pt-1">
              Catatan cucian: <span className="text-slate-700">{order.notes}</span>
            </p>
          )}
        </section>

        {/* Tombol Aksi */}
        <div className="no-print grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <a
            href={
              !isAuthenticated || order.customerPhone.includes('*')
                ? `https://wa.me/?text=${encodeURIComponent(shareText)}`
                : toWhatsAppLink(order.customerPhone, shareText)
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-lg bg-brand-600 text-white hover:bg-brand-800 font-semibold text-sm transition-all"
          >
            <Send className="w-4 h-4" />
            <span>{isAuthenticated ? 'Kirim / Bagikan via WhatsApp' : 'Bagikan via WhatsApp'}</span>
          </a>

          <Button
            variant="secondary"
            size="md"
            onClick={() => window.print()}
            className="w-full"
          >
            <Download className="w-4 h-4 text-slate-600" />
            <span>Download Nota</span>
          </Button>
        </div>

        <p className="no-print text-center text-xs text-slate-500 pb-4">
          {isAuthenticated
            ? `Mode Kasir & Pemilik · Nota #${order.orderCode}.`
            : `Nota digital publik JB Laundry · Nota #${order.orderCode}.`}
        </p>
      </div>
    </div>
  );
}

export default PublicReceiptPage;
