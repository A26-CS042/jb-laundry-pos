import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CheckCircle2, Copy, Download, ExternalLink, Loader2, MessageCircle, Plus, X } from 'lucide-react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { SubmittedReceipt } from '../../types/pos';
import {
  buildWhatsAppReceiptText,
  formatRupiah,
  formatWeightId,
  getPaymentMethodLabel,
} from '../../utils/format';
import { downloadReceiptPdf } from '../../utils/pdfReceipt';
import { isValidUuid, openWhatsAppDraft } from '../../utils/waDraftLauncher';

export interface OrderSuccessModalProps {
  receipt: SubmittedReceipt | null;
  onCreateNewTransaction: () => void;
  onNotifyCopied: () => void;
}

export function OrderSuccessModal({
  receipt,
  onCreateNewTransaction,
  onNotifyCopied,
}: OrderSuccessModalProps): JSX.Element | null {
  const [copied, setCopied] = useState<boolean>(false);
  const [isPreparingWa, setIsPreparingWa] = useState<boolean>(false);

  if (!receipt) return null;

  const receiptText = buildWhatsAppReceiptText({
    orderCode: receipt.orderCode,
    trackingCode: receipt.trackingCode,
    customerName: receipt.customerName,
    serviceTab: receipt.serviceTab,
    washModeLabel: receipt.washModeLabel,
    packageLabel: receipt.packageLabel,
    weightKg: receipt.weightKg,
    pricePerKg: receipt.pricePerKg,
    rawKiloanPrice: receipt.rawKiloanPrice,
    additionalFee: receipt.additionalFee,
    customSatuanPrice: receipt.customSatuanPrice,
    customDryCleanPrice: receipt.customDryCleanPrice,
    selectedSatuan: receipt.selectedSatuan,
    selectedDryClean: receipt.selectedDryClean,
    subtotalRaw: receipt.subtotalRaw,
    roundingDelta: receipt.roundingDelta,
    totalPrice: receipt.totalPrice,
    paymentStatus: receipt.paymentStatus,
    paymentMethod: receipt.paymentMethod,
    amountPaid: receipt.amountPaid,
    amountDue: receipt.amountDue,
    cashReceived: receipt.cashReceived,
    changeAmount: receipt.changeAmount,
    estimateDateLabel: receipt.estimateDateLabel,
    estimateTimeLabel: receipt.estimateTimeLabel,
    notes: receipt.notes,
  });

  const handleOpenWhatsApp = async (): Promise<void> => {
    if (isPreparingWa) return;
    setIsPreparingWa(true);
    try {
      const request = isValidUuid(receipt.orderId)
        ? {
            context: 'ORDER_CONFIRMATION' as const,
            order_id: receipt.orderId,
          }
        : {
            context: 'ORDER_CONFIRMATION' as const,
            order_code: receipt.orderCode,
            customer_name: receipt.customerName,
            customer_phone: receipt.customerPhone,
            service_name: `${receipt.washModeLabel} (${receipt.packageLabel})`,
            total_price: receipt.totalPrice,
            estimated_completion: `${receipt.estimateDateLabel}, ${receipt.estimateTimeLabel}`,
            payment_status: (receipt.paymentStatus === 'PAID' ? 'LUNAS' : 'BELUM_LUNAS') as
              | 'LUNAS'
              | 'BELUM_LUNAS',
          };

      await openWhatsAppDraft({
        request,
        fallbackPhone: receipt.customerPhone,
        fallbackMessage: receiptText,
      });
    } finally {
      setIsPreparingWa(false);
    }
  };

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(receiptText);
      setCopied(true);
      onNotifyCopied();
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback jika clipboard diblokir browser
    }
  };

  const isPartialPaid = receipt.paymentStatus === 'UNPAID' && (receipt.amountPaid ?? 0) > 0;
  const remainingDue = receipt.amountDue ?? Math.max(0, receipt.totalPrice - (receipt.amountPaid ?? 0));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-success-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
        {/* Header Modal */}
        <div className="px-6 pt-6 pb-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-green-100 text-green-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h3 id="modal-success-title" className="text-lg font-bold text-slate-900">
                Nota Berhasil Diterbitkan!
              </h3>
              <p className="text-xs text-slate-500 tabular-nums">
                No. Nota: <span className="font-semibold text-slate-700">#{receipt.orderCode}</span>
              </p>
              {receipt.trackingCode && (
                <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                  Kode Lacak:{' '}
                  <span className="font-mono font-bold text-brand-700">{receipt.trackingCode}</span>
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onCreateNewTransaction}
            aria-label="Tutup modal dan buat transaksi baru"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Ringkasan Transaksi */}
        <div className="px-6 py-4 space-y-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-slate-900">{receipt.customerName}</p>
              <p className="text-xs text-slate-500">{receipt.customerPhone}</p>
            </div>
            <Badge variant={receipt.paymentStatus === 'PAID' ? 'success' : 'warning'}>
              {receipt.paymentStatus === 'PAID'
                ? 'Lunas'
                : isPartialPaid
                ? 'DP / Cicilan'
                : 'Belum Lunas'}
            </Badge>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
            {receipt.serviceTab === 'KILOAN' && receipt.weightKg > 0 && (
              <div className="flex justify-between gap-2 text-xs">
                <span className="text-slate-700">
                  {receipt.washModeLabel} · {receipt.packageLabel} ({formatWeightId(receipt.weightKg)} kg)
                </span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(receipt.rawKiloanPrice)}
                </span>
              </div>
            )}

            {(receipt.additionalFee ?? 0) > 0 && (
              <div className="flex justify-between gap-2 text-xs">
                <span className="text-slate-700">Treatment Noda / Khusus</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(receipt.additionalFee ?? 0)}
                </span>
              </div>
            )}

            {receipt.selectedSatuan.map((entry) => (
              <div key={entry.item.id} className="flex justify-between gap-2 text-xs">
                <span className="text-slate-700">
                  {entry.item.name} ({entry.quantity} pcs)
                </span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(entry.subtotal)}
                </span>
              </div>
            ))}

            {(receipt.customSatuanPrice ?? 0) > 0 && (
              <div className="flex justify-between gap-2 text-xs">
                <span className="text-slate-700">Item Satuan Lainnya</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(receipt.customSatuanPrice ?? 0)}
                </span>
              </div>
            )}

            {receipt.selectedDryClean?.map((entry) => (
              <div key={`dc-${entry.item.id}`} className="flex justify-between gap-2 text-xs">
                <span className="text-slate-700">
                  Dry Clean · {entry.item.name} ({entry.quantity} pcs)
                </span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(entry.subtotal)}
                </span>
              </div>
            ))}

            {(receipt.customDryCleanPrice ?? 0) > 0 && (
              <div className="flex justify-between gap-2 text-xs">
                <span className="text-slate-700">Dry Clean Lainnya</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(receipt.customDryCleanPrice ?? 0)}
                </span>
              </div>
            )}

            {receipt.roundingDelta !== 0 && (
              <div className="flex justify-between gap-2 text-xs text-slate-500">
                <span>Pembulatan</span>
                <span className="tabular-nums">{formatRupiah(receipt.roundingDelta)}</span>
              </div>
            )}

            <div className="border-t border-dashed border-slate-300 pt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-w-0">
              <span className="font-semibold text-slate-900 shrink-0">Total Tagihan</span>
              <span className="text-lg font-bold text-slate-900 tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]">
                {formatRupiah(receipt.totalPrice)}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
              <span>Metode Pembayaran</span>
              <span className="font-semibold text-slate-800">
                {getPaymentMethodLabel(receipt.paymentMethod)}
              </span>
            </div>

            {receipt.paymentStatus === 'PAID' &&
              receipt.paymentMethod === 'CASH' &&
              receipt.cashReceived > 0 && (
                <div className="flex items-center justify-between text-xs text-green-700 font-semibold">
                  <span>Kembalian (dari {formatRupiah(receipt.cashReceived)})</span>
                  <span className="tabular-nums">{formatRupiah(receipt.changeAmount)}</span>
                </div>
              )}

            {isPartialPaid && (
              <>
                <div className="flex items-center justify-between text-xs text-slate-700 font-semibold">
                  <span>DP Dibayar</span>
                  <span className="tabular-nums">{formatRupiah(receipt.amountPaid ?? 0)}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-amber-700 font-semibold">
                  <span>Sisa Tagihan</span>
                  <span className="tabular-nums">{formatRupiah(remainingDue)}</span>
                </div>
              </>
            )}
          </div>

          <p className="text-xs text-slate-500">
            Estimasi selesai:{' '}
            <span className="font-semibold text-slate-700">
              {receipt.estimateDateLabel}, {receipt.estimateTimeLabel}
            </span>
          </p>
        </div>

        {/* Tombol Aksi */}
        <div className="px-6 pb-6 pt-2 flex flex-col gap-2">
          <button
            type="button"
            disabled={isPreparingWa}
            onClick={() => void handleOpenWhatsApp()}
            className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-lg border border-green-600 bg-white text-green-700 hover:bg-green-50 font-semibold text-[15px] active:scale-[0.98] transition-all disabled:opacity-55"
          >
            {isPreparingWa ? (
              <Loader2 className="w-[18px] h-[18px] animate-spin" />
            ) : (
              <MessageCircle className="w-[18px] h-[18px]" />
            )}
            <span>{isPreparingWa ? 'Menyiapkan Pesan WA...' : 'Kirim Nota via WhatsApp'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" size="md" onClick={handleCopy} className="w-full">
              {copied ? (
                <Check className="w-4 h-4 text-green-700" />
              ) : (
                <Copy className="w-4 h-4 text-slate-500" />
              )}
              <span>{copied ? 'Tersalin!' : 'Salin Teks'}</span>
            </Button>

            <Link
              to={`/nota/${receipt.orderId}`}
              className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-lg border border-slate-300 bg-white text-slate-900 hover:bg-slate-50 font-semibold text-[15px] active:scale-[0.98] transition-all"
            >
              <ExternalLink className="w-4 h-4 text-slate-500" />
              <span>Lihat Nota</span>
            </Link>
          </div>

          <Button
            variant="secondary"
            size="md"
            onClick={() => downloadReceiptPdf(receipt)}
            className="w-full"
          >
            <Download className="w-4 h-4 text-brand-600" />
            <span>Download Nota</span>
          </Button>

          <Button
            variant="primary"
            size="lg"
            onClick={onCreateNewTransaction}
            className="w-full mt-1"
          >
            <Plus className="w-5 h-5" />
            <span>Buat Transaksi Baru</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

export default OrderSuccessModal;
