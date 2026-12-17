import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowLeft, Check, Download, RefreshCw, Send, XCircle } from 'lucide-react';
import { Button } from '../components/ui/button';
import { StatusDot, PaymentLabel } from '../components/ui/status';
import { Skeleton, SkeletonRegion } from '../components/ui/skeleton';
import { RevealGroup, RevealItem } from '../components/ui/reveal';
import { Wordmark } from '../components/brand/Wordmark';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { OrderRecord, UiOrderStatus } from '../types/pos';
import {
  formatCompletionEstimate,
  formatIndonesianDateInfo,
  formatRupiah,
  formatWeightId,
  getPaymentMethodLabel,
  isValidIndonesianPhone,
  toWhatsAppLink,
} from '../utils/format';
import { uiStatusMeta } from '../utils/orderStatus';
import { fetchPublicReceipt } from '../services/posApi';
import { downloadReceiptPdf } from '../utils/pdfReceipt';
import { getSavedOrderCashier } from '../utils/orderCashierStore';
import { getSavedOrderItems } from '../utils/orderItemsStore';
import { deserializeReceiptSatuanItems } from '../utils/pricing';
import { OUTLET_ADDRESS, OUTLET_HOURS, OUTLET_WA_DISPLAY, OUTLET_WA_PHONE } from '../config/outlet';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getReceiptSteps(orderSource: OrderRecord['orderSource']): readonly string[] {
  return [
    'Diterima',
    'Sedang Dicuci',
    orderSource === 'WHATSAPP' ? 'Siap Diantar' : 'Siap Diambil',
    'Selesai',
  ];
}

function getActiveStepIndex(status: UiOrderStatus): number {
  if (status === 'CANCELLED') return -1;
  if (status === 'RECEIVED') return 0;
  if (status === 'WASHING' || status === 'IRONING') return 1;
  if (status === 'READY_PICKUP' || status === 'READY_DELIVERY') return 2;
  return 4;
}

function toTitleCase(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1).toLowerCase() : value;
}

function LineItem({ title, detail, amount }: { title: string; detail?: string; amount: number }): JSX.Element {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <p className="text-body font-semibold text-ink">{title}</p>
        {detail && <p className="mt-0.5 text-caption tabular-nums text-ink-3">{detail}</p>}
      </div>
      <p className="shrink-0 text-body font-semibold tabular-nums text-ink">{formatRupiah(amount)}</p>
    </div>
  );
}

function ProgressTrack({
  steps,
  activeIndex,
}: {
  steps: readonly string[];
  activeIndex: number;
}): JSX.Element {
  const lastIndex = steps.length - 1;
  const fill = Math.min(Math.max(activeIndex, 0), lastIndex) / lastIndex;
  return (
    <div>
      <div className="relative mx-3 h-1 rounded-full bg-ink/[0.08]">
        <motion.div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-full origin-left rounded-full bg-brand-600"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: fill, transition: { duration: 0.4, ease: 'easeOut', delay: 0.15 } }}
        />
      </div>
      <ol className="mt-3 grid grid-cols-4" aria-label="Progres pesanan">
        {steps.map((label, index) => {
          const done = index < activeIndex || activeIndex >= steps.length;
          const current = index === activeIndex;
          return (
            <li
              key={label}
              aria-current={current ? 'step' : undefined}
              className={cn(
                'flex flex-col items-center gap-1.5 text-center text-caption',
                index === 0 && 'items-start text-left',
                index === lastIndex && 'items-end text-right'
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  '-mt-[22px] flex size-5 items-center justify-center rounded-full border-2 bg-white',
                  done ? 'border-brand-600 bg-brand-600 text-white' : current ? 'border-brand-600' : 'border-ink/15'
                )}
              >
                {done && <Check className="size-3" />}
                {current && <span className="size-2 rounded-full bg-brand-600" />}
              </span>
              <span className={cn(current ? 'font-bold text-ink' : done ? 'font-semibold text-ink-2' : 'font-medium text-ink-3')}>
                {label}
                {done && <span className="sr-only"> (selesai)</span>}
                {current && <span className="sr-only"> (tahap saat ini)</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function PublicReceiptPage(): JSX.Element {
  const { orderId } = useParams<{ orderId?: string }>();
  const { orders, isAuthenticated } = useApp();

  const localMatch = orderId
    ? orders.find(
        (o) =>
          o.id === orderId ||
          o.orderCode === orderId ||
          o.trackingCode?.toUpperCase() === orderId.toUpperCase()
      ) || null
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

  const applyRemoteReceipt = useCallback(
    (remote: NonNullable<Awaited<ReturnType<typeof fetchPublicReceipt>>>) => {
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
      setOrder((prev) => {
        const prevCashier =
          prev?.cashierName &&
          prev.cashierName !== 'Kasir Outlet' &&
          prev.cashierName !== 'Kasir JB Laundry'
            ? prev.cashierName
            : null;
        const resolvedCashier =
          remote.cashier_name || getSavedOrderCashier(remote.id) || prevCashier || 'Kasir JB Laundry';

        const remoteSatuan = deserializeReceiptSatuanItems(remote.pricing.satuan_items);
        const remoteDryClean = deserializeReceiptSatuanItems(remote.pricing.dry_clean_items);
        const savedLocal =
          remoteSatuan.length === 0 && remoteDryClean.length === 0
            ? getSavedOrderItems(remote.id)
            : null;
        const resolvedSatuan =
          remoteSatuan.length > 0
            ? remoteSatuan
            : prev?.selectedSatuan?.length
            ? prev.selectedSatuan
            : savedLocal?.selectedSatuan ?? [];
        const resolvedDryClean =
          remoteDryClean.length > 0
            ? remoteDryClean
            : prev?.selectedDryClean?.length
            ? prev.selectedDryClean
            : savedLocal?.selectedDryClean ?? [];
        const itemizedTotal =
          resolvedSatuan.reduce((sum, entry) => sum + entry.subtotal, 0) +
          resolvedDryClean.reduce((sum, entry) => sum + entry.subtotal, 0);

        return {
          id: remote.id,
          orderCode: remote.order_code,
          trackingCode: remote.tracking_code ?? prev?.trackingCode ?? null,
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
          customSatuanPrice: Math.max(0, remote.pricing.satuan_price - itemizedTotal),
          selectedSatuan: resolvedSatuan,
          customDryCleanPrice: 0,
          selectedDryClean: resolvedDryClean,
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
          cashierName: resolvedCashier,
          notes: prev?.notes || '',
        };
      });
    },
    []
  );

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

  const backHref = isAuthenticated ? '/pesanan' : '/';
  const backLabel = isAuthenticated ? 'Daftar pesanan' : 'Beranda';

  const topBar = (
    <header className="no-print mx-auto flex max-w-[560px] items-center justify-between gap-4 px-4 py-4 sm:py-6">
      <Link to="/" className="rounded-inset" aria-label="JB Laundry, beranda">
        <Wordmark className="h-[30px]" />
      </Link>
      <div className="flex items-center gap-2">
        {lookupUuid && (
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void refreshReceipt()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-[13px] font-semibold text-brand-700 shadow-ring transition-colors duration-150 ease-out hover:bg-brand-50 disabled:opacity-55 [&_svg]:size-4"
          >
            <RefreshCw aria-hidden="true" className={cn(isRefreshing && 'motion-safe:animate-spin')} />
            <span>Perbarui Status</span>
          </button>
        )}
        <Link
          to={backHref}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-[13px] font-semibold text-ink-2 shadow-ring transition-colors duration-150 ease-out hover:text-ink [&_svg]:size-4"
        >
          <ArrowLeft aria-hidden="true" />
          {backLabel}
        </Link>
      </div>
    </header>
  );

  if (isLoading) {
    return (
      <div className="min-h-dvh bg-canvas">
        {topBar}
        <SkeletonRegion label="Memuat nota digital" className="mx-auto max-w-[560px] px-4">
          <div className="rounded-surface bg-white p-6 shadow-ring sm:p-8">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="mt-2 h-8 w-56" />
            <Skeleton className="mt-8 h-1 w-full" />
            <div className="mt-8 grid grid-cols-2 gap-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
            <Skeleton className="mt-8 h-14 w-full rounded-inset" />
          </div>
        </SkeletonRegion>
      </div>
    );
  }

  if (notFound || !order) {
    return (
      <div className="min-h-dvh bg-canvas">
        {topBar}
        <main className="mx-auto max-w-[560px] px-4 pt-6">
          <div className="rounded-surface bg-white p-6 shadow-ring sm:p-8">
            <h1 className="text-page font-bold text-ink">Nota tidak ditemukan</h1>
            <p className="mt-2 text-body text-ink-2">
              Tautan nota mungkin terpotong saat disalin. Buka lagi tautan dari WhatsApp, atau minta kasir mengirim
              ulang lewat {OUTLET_WA_DISPLAY}.
            </p>
            <a
              href={toWhatsAppLink(OUTLET_WA_PHONE, 'Halo JB Laundry, tolong kirim ulang tautan nota saya.')}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-success px-5 text-[15px] font-semibold text-white transition-[transform,background-color] duration-150 ease-out hover:bg-[#055C38] active:scale-[0.98] [&_svg]:size-[18px]"
            >
              <Send aria-hidden="true" />
              Minta kirim ulang
            </a>
          </div>
        </main>
      </div>
    );
  }

  const statusMeta = uiStatusMeta(order.status);
  const receiptSteps = getReceiptSteps(order.orderSource);
  const activeStepIndex = getActiveStepIndex(order.status);
  const amountDue = order.amountDue ?? (order.paymentStatus === 'PAID' ? 0 : order.totalPrice);

  const shareText = `Nota Digital JB Laundry\nNo. Nota: #${order.orderCode}${
    order.trackingCode ? `\nKode Lacak: ${order.trackingCode}` : ''
  }\nPelanggan: ${order.customerName}\nTotal: ${formatRupiah(
    order.totalPrice
  )} (${order.paymentStatus === 'PAID' ? 'Lunas' : 'Belum lunas'})\nTautan: ${window.location.href}`;
  // Halaman publik hanya menerima nomor tersamar; tanpa nomor utuh, WhatsApp dibuka untuk memilih kontak sendiri.
  const canSendToCustomer =
    isAuthenticated && !order.customerPhone.includes('*') && isValidIndonesianPhone(order.customerPhone);
  const shareHref = canSendToCustomer
    ? toWhatsAppLink(order.customerPhone, shareText)
    : `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  return (
    <div className="min-h-dvh bg-canvas print:bg-white">
      {topBar}
      <main className="mx-auto max-w-[560px] px-4 pb-16">
        <RevealGroup>
          <RevealItem>
            <article className="rounded-surface border border-transparent bg-white shadow-ring print:shadow-none">
              <div className="p-6 sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                  <div>
                    <p className="text-caption font-semibold text-ink-3">Nota digital</p>
                    <h1 className="mt-1 text-[26px] font-extrabold tabular-nums leading-tight tracking-[-0.01em] text-ink">
                      #{order.orderCode}
                    </h1>
                    {order.trackingCode && (
                      <p className="mt-1 text-caption text-ink-3">
                        Kode lacak:{' '}
                        <span className="font-mono font-bold text-brand-700">{order.trackingCode}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-start gap-1 sm:items-end">
                    <StatusDot tone={statusMeta.tone}>{statusMeta.label}</StatusDot>
                    <PaymentLabel status={order.paymentStatus} />
                  </div>
                </div>

                {activeStepIndex >= 0 ? (
                  <div className="mt-8">
                    <ProgressTrack steps={receiptSteps} activeIndex={activeStepIndex} />
                  </div>
                ) : (
                  <div className="mt-6 flex items-start gap-3 rounded-inset bg-danger-soft px-4 py-3 text-ui text-danger">
                    <XCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    <p>
                      <span className="font-bold">Pesanan dibatalkan.</span>{' '}
                      {order.statusReason || 'Hubungi kasir bila ada pertanyaan.'}
                    </p>
                  </div>
                )}

                <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 text-ui">
                  {[
                    ...(order.trackingCode ? [['Kode lacak', order.trackingCode] as const] : []),
                    ['Pelanggan', order.customerName] as const,
                    ['Tanggal masuk', order.createdAtLabel] as const,
                    ['Kasir', order.cashierName] as const,
                    ['Pembayaran', getPaymentMethodLabel(order.paymentMethod)] as const,
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-caption text-ink-3">{label}</dt>
                      <dd
                        className={cn(
                          'mt-0.5 break-words font-semibold text-ink',
                          label === 'Kode lacak' && 'font-mono font-bold text-brand-700'
                        )}
                      >
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div aria-hidden="true" className="mx-6 border-t-2 border-dashed border-ink/10 sm:mx-8" />

              <div className="p-6 sm:p-8">
                <h2 className="text-caption font-semibold text-ink-3">Rincian</h2>
                <div className="mt-1 divide-y divide-ink/[0.06]">
                  {order.weightKg > 0 && (
                    <LineItem
                      title={`Kiloan · ${order.washModeLabel}`}
                      detail={`${toTitleCase(order.packageLabel)} · ${formatWeightId(order.weightKg)} kg × ${formatRupiah(order.pricePerKg)}`}
                      amount={order.rawKiloanPrice}
                    />
                  )}
                  {(order.additionalFee ?? 0) > 0 && (
                    <LineItem title="Treatment noda / khusus" detail="Biaya per nota" amount={order.additionalFee ?? 0} />
                  )}
                  {order.selectedSatuan.map((entry) => (
                    <LineItem
                      key={entry.item.id}
                      title={`Satuan · ${entry.item.name}`}
                      detail={`${entry.quantity} × ${formatRupiah(entry.item.price)}`}
                      amount={entry.subtotal}
                    />
                  ))}
                  {(order.customSatuanPrice ?? 0) > 0 && (
                    <LineItem title="Item satuan" detail="Sesuai nota kasir" amount={order.customSatuanPrice ?? 0} />
                  )}
                  {order.selectedDryClean?.map((entry) => (
                    <LineItem
                      key={`dc-${entry.item.id}`}
                      title={`Dry clean · ${entry.item.name}`}
                      detail={`${entry.quantity} × ${formatRupiah(entry.item.price)}`}
                      amount={entry.subtotal}
                    />
                  ))}
                  {(order.customDryCleanPrice ?? 0) > 0 && (
                    <LineItem title="Dry clean lainnya" detail="Sesuai nota kasir" amount={order.customDryCleanPrice ?? 0} />
                  )}
                </div>

                <dl className="mt-4 flex flex-col gap-2 border-t border-ink/[0.08] pt-4 text-ui tabular-nums text-ink-2">
                  <div className="flex justify-between">
                    <dt>Subtotal</dt>
                    <dd>{formatRupiah(order.subtotalRaw)}</dd>
                  </div>
                  {order.roundingDelta !== 0 && (
                    <div className="flex justify-between">
                      <dt>Pembulatan</dt>
                      <dd>{formatRupiah(order.roundingDelta)}</dd>
                    </div>
                  )}
                  <div className="mt-2 flex items-baseline justify-between text-ink">
                    <dt className="text-section font-bold">Total</dt>
                    <dd className="text-[30px] font-extrabold leading-none tracking-[-0.015em]">
                      {formatRupiah(order.totalPrice)}
                    </dd>
                  </div>
                  {order.paymentStatus === 'UNPAID' && amountDue > 0 && (
                    <div className="mt-1 flex justify-between font-semibold text-warning">
                      <dt>Sisa tagihan saat ambil</dt>
                      <dd>{formatRupiah(amountDue)}</dd>
                    </div>
                  )}
                </dl>
              </div>
            </article>
          </RevealItem>

          <RevealItem>
            <section className="mt-8 px-1" aria-labelledby="ketentuan-title">
              <h2 id="ketentuan-title" className="text-section font-bold text-ink">
                Ketentuan pengambilan
              </h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-ui text-ink-2 marker:text-ink-3">
                <li>Cucian yang rusak, kelunturan atau menyusut karena sifat bahan pakaian, adalah resiko konsumen.</li>
                <li>Pengaduan atau komplain kami layani 1x24 jam setelah pengambilan. Lebih dari itu tidak kami proses.</li>
                <li>Penggantian atas kerusakan dan kehilangan pakaian 10 kali dari harga cucian, maksimal Rp. 100.000,-</li>
                <li>Harap hitung dan periksa jumlah pakaian pada saat sebelum pencucian. Pastikan yang Anda hitung sesuai dengan jumlah yang tertulis di nota.</li>
                <li>Barang yang tidak diambil setelah 30 hari dari tanggal pencucian, jika terjadi kerusakan atau kehilangan kami tidak bertanggung jawab atau ganti rugi.</li>
              </ul>
              {order.notes && (
                <p className="mt-3 text-ui text-ink-3">
                  Catatan cucian: <span className="text-ink-2">{order.notes}</span>
                </p>
              )}
            </section>

            <div className="no-print mt-8 grid gap-3 sm:grid-cols-2">
              <a
                href={shareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand-600 px-5 text-[15px] font-semibold text-white transition-[transform,background-color] duration-150 ease-out hover:bg-brand-700 active:scale-[0.98] [&_svg]:size-[18px]"
              >
                <Send aria-hidden="true" />
                {canSendToCustomer ? 'Kirim ke WhatsApp pelanggan' : 'Bagikan lewat WhatsApp'}
              </a>
              <Button variant="secondary" onClick={() => downloadReceiptPdf(order)} className="h-12 w-full">
                <Download aria-hidden="true" />
                Download Nota
              </Button>
            </div>

            <p className="no-print mt-8 text-center text-caption text-ink-3">
              {OUTLET_ADDRESS}
              <br />
              WA: {OUTLET_WA_DISPLAY} · {OUTLET_HOURS}
              <br />
              Halaman ini bisa dibuka tanpa login.
            </p>
          </RevealItem>
        </RevealGroup>
      </main>
    </div>
  );
}

export default PublicReceiptPage;
