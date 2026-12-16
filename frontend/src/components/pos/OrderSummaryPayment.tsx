import React from 'react';
import {
  Banknote,
  Check,
  Clock,
  Copy,
  Landmark,
  Loader2,
  QrCode,
  ReceiptText,
} from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Segmented } from '../ui/segmented';
import { cn } from '../../lib/utils';
import {
  CashierPaymentSchedule,
  PaymentMethod,
  PriceCalculationResult,
  RoundingRule,
  SelectedSatuanItem,
  ServiceTab,
} from '../../types/pos';
import { formatRupiah, formatWeightId } from '../../utils/format';
import { getQuickCashDenominations } from '../../utils/pricing';

const PAYMENT_SCHEDULE_OPTIONS: ReadonlyArray<{ value: CashierPaymentSchedule; label: string }> = [
  { value: 'FULL', label: 'Bayar lunas' },
  { value: 'DP', label: 'DP / Cicilan' },
  { value: 'LATER', label: 'Bayar nanti' },
];

export interface OrderSummaryPaymentProps {
  draftOrderCode: string;
  serviceTab: ServiceTab;
  washModeLabel: string;
  packageLabel: string;
  weightKg: number;
  isWeightOverLimit?: boolean;
  selectedSatuan: SelectedSatuanItem[];
  customSatuanPrice: number;
  selectedDryClean: SelectedSatuanItem[];
  customDryCleanPrice: number;
  pricing: PriceCalculationResult;
  roundingRule: RoundingRule;
  estimateDateLabel: string;
  estimateTimeLabel: string;
  paymentSchedule: CashierPaymentSchedule;
  paymentMethod: PaymentMethod;
  cashInputText: string;
  cashReceived: number;
  cashError?: string;
  dpAmount: number;
  dpInputText: string;
  dpError?: string;
  isSubmitting: boolean;
  copiedReceipt: boolean;
  onPaymentScheduleChange: (schedule: CashierPaymentSchedule) => void;
  onPaymentMethodChange: (method: PaymentMethod) => void;
  onCashInputChange: (raw: string) => void;
  onQuickCashSelect: (amount: number) => void;
  onDpInputChange: (raw: string) => void;
  onQuickDpSelect: (amount: number) => void;
  onSubmit: () => void;
  onCopyReceipt: () => void;
}

export function OrderSummaryPayment({
  draftOrderCode,
  serviceTab,
  washModeLabel,
  packageLabel,
  weightKg,
  isWeightOverLimit = false,
  selectedSatuan,
  customSatuanPrice,
  selectedDryClean,
  customDryCleanPrice,
  pricing,
  roundingRule,
  estimateDateLabel,
  estimateTimeLabel,
  paymentSchedule,
  paymentMethod,
  cashInputText,
  cashReceived,
  cashError,
  dpAmount,
  dpInputText,
  dpError,
  isSubmitting,
  copiedReceipt,
  onPaymentScheduleChange,
  onPaymentMethodChange,
  onCashInputChange,
  onQuickCashSelect,
  onDpInputChange,
  onQuickDpSelect,
  onSubmit,
  onCopyReceipt,
}: OrderSummaryPaymentProps): JSX.Element {
  const payLater = paymentSchedule === 'LATER';
  const isDpMode = paymentSchedule === 'DP';
  const isFullMode = paymentSchedule === 'FULL';

  const hasKiloanLine = serviceTab === 'KILOAN' && weightKg > 0;
  const hasAnyLine =
    hasKiloanLine ||
    selectedSatuan.length > 0 ||
    customSatuanPrice > 0 ||
    selectedDryClean.length > 0 ||
    customDryCleanPrice > 0 ||
    pricing.additionalFee > 0;

  const quickDenominations = getQuickCashDenominations(pricing.totalPrice);
  const quickDpPresets = (() => {
    if (pricing.totalPrice <= 1000) return [];
    const candidates = new Set<number>();
    const halfRounded = Math.floor(pricing.totalPrice / 2 / 1000) * 1000;
    if (halfRounded >= 1000 && halfRounded < pricing.totalPrice) {
      candidates.add(halfRounded);
    }
    for (const fixed of [10000, 20000, 50000]) {
      if (fixed < pricing.totalPrice) {
        candidates.add(fixed);
      }
    }
    return Array.from(candidates).sort((a, b) => a - b).slice(0, 3);
  })();
  const cashChange = cashReceived - pricing.totalPrice;
  const isExactCashSelected =
    pricing.totalPrice > 0 && cashReceived === pricing.totalPrice;

  const roundingLabel =
    roundingRule.mode === 'FLOOR'
      ? 'Pembulatan tunai ke bawah (ribuan)'
      : 'Pembulatan tunai (ribuan terdekat)';

  const totalPriceFormatted = formatRupiah(pricing.totalPrice);

  return (
    <div className="min-w-0 flex flex-col gap-4 lg:bg-white lg:border lg:border-slate-200 lg:rounded-xl lg:p-6 lg:gap-5 lg:sticky lg:top-[96px]">
      {/* Ringkasan Nota */}
      <section
        aria-labelledby="heading-ringkasan-nota"
        className="min-w-0 bg-white border border-slate-200 rounded-xl p-4 lg:bg-transparent lg:border-0 lg:rounded-none lg:p-0 flex flex-col gap-4 lg:gap-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2
            id="heading-ringkasan-nota"
            className="text-base font-semibold text-slate-900 leading-[22.4px]"
          >
            <span className="hidden lg:inline">Ringkasan Nota</span>
            <span className="lg:hidden">Ringkasan</span>
          </h2>
          <span className="hidden lg:inline text-xs text-slate-500 tabular-nums">
            #{draftOrderCode}
          </span>
        </div>

        <div className="flex flex-col gap-3 min-w-0">
          {isWeightOverLimit && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 leading-[18px]"
            >
              Berat cucian melebihi batas maksimal 50 kg. Ubah berat menjadi maksimal 50 kg agar tagihan kiloan dapat dihitung.
            </div>
          )}

          {!hasAnyLine ? (
            <p className="text-[13px] text-slate-400 py-2">
              {serviceTab === 'KILOAN'
                ? 'Masukkan berat cucian atau pilih item satuan untuk melihat rincian tagihan.'
                : 'Pilih minimal 1 item satuan atau masukkan nominal manual untuk menghitung tagihan.'}
            </p>
          ) : (
            <>
              {hasKiloanLine && (
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5 min-w-0">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 leading-[21px]">
                      {washModeLabel} · {packageLabel}
                    </p>
                    <p className="text-xs text-slate-500 leading-[18px] tabular-nums">
                      {formatWeightId(weightKg)} kg × {formatRupiah(pricing.pricePerKg)}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 leading-[21px] tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]">
                    {formatRupiah(pricing.rawKiloanPrice)}
                  </p>
                </div>
              )}

              {pricing.additionalFee > 0 && (
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5 min-w-0">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 leading-[21px]">
                      Treatment Noda / Khusus
                    </p>
                    <p className="text-xs text-slate-500 leading-[18px]">Biaya flat per nota</p>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 leading-[21px] tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]">
                    {formatRupiah(pricing.additionalFee)}
                  </p>
                </div>
              )}

              {selectedSatuan.map((entry) => (
                <div key={entry.item.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5 min-w-0">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 leading-[21px]">
                      {entry.item.name}
                    </p>
                    <p className="text-xs text-slate-500 leading-[18px] tabular-nums">
                      {entry.quantity} × {formatRupiah(entry.item.price)}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 leading-[21px] tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]">
                    {formatRupiah(entry.subtotal)}
                  </p>
                </div>
              ))}

              {customSatuanPrice > 0 && (
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5 min-w-0">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 leading-[21px]">
                      Item Satuan Lainnya
                    </p>
                    <p className="text-xs text-slate-500 leading-[18px]">Input nominal manual</p>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 leading-[21px] tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]">
                    {formatRupiah(customSatuanPrice)}
                  </p>
                </div>
              )}

              {selectedDryClean.map((entry) => (
                <div key={`dc-${entry.item.id}`} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5 min-w-0">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 leading-[21px]">
                      Dry Clean · {entry.item.name}
                    </p>
                    <p className="text-xs text-slate-500 leading-[18px] tabular-nums">
                      {entry.quantity} × {formatRupiah(entry.item.price)}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 leading-[21px] tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]">
                    {formatRupiah(entry.subtotal)}
                  </p>
                </div>
              ))}

              {customDryCleanPrice > 0 && (
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5 min-w-0">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 leading-[21px]">
                      Dry Clean Lainnya
                    </p>
                    <p className="text-xs text-slate-500 leading-[18px]">Input nominal manual</p>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 leading-[21px] tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]">
                    {formatRupiah(customDryCleanPrice)}
                  </p>
                </div>
              )}
            </>
          )}

          <div className="border-t border-dashed border-slate-300 my-0.5" />

          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-sm text-slate-600 leading-[21px] min-w-0">
            <span className="shrink-0">Subtotal</span>
            <span className="tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]">
              {formatRupiah(pricing.subtotalRaw)}
            </span>
          </div>

          {pricing.roundingDelta !== 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-sm text-slate-600 leading-[21px] min-w-0">
              <span className="shrink-0">{roundingLabel}</span>
              <span className="tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]">
                {formatRupiah(pricing.roundingDelta)}
              </span>
            </div>
          )}

          {!payLater && paymentMethod !== 'CASH' && pricing.subtotalRaw % 1000 !== 0 && (
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 leading-[18px]">
              <span>Pembulatan</span>
              <span>Tidak berlaku ({paymentMethod === 'QRIS' ? 'QRIS' : 'Transfer'} bayar penuh)</span>
            </div>
          )}

          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pt-1 min-w-0">
            <span className="text-base font-semibold text-slate-900 leading-6 shrink-0">
              Total bayar
            </span>
            <span
              className={cn(
                'font-bold text-slate-900 leading-[1.2] tracking-[-0.01em] tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]',
                totalPriceFormatted.length <= 10
                  ? 'text-[32px]'
                  : totalPriceFormatted.length <= 13
                  ? 'text-[26px]'
                  : totalPriceFormatted.length <= 16
                  ? 'text-[22px]'
                  : 'text-lg'
              )}
            >
              {totalPriceFormatted}
            </span>
          </div>
        </div>

        {/* Estimasi Waktu Selesai */}
        <div className="bg-brand-50 border border-brand-100 rounded-xl p-4 flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-brand-600 leading-[19.5px]">
            Estimasi Waktu Selesai
          </span>

          <div className="flex items-center gap-3">
            <Clock className="w-7 h-7 text-brand-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xl font-bold text-slate-900 leading-[30px]">
                {estimateDateLabel}
              </p>
              <p className="text-sm font-semibold text-slate-600 leading-[21px]">
                {estimateTimeLabel}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-500 leading-[18px]">
            Estimasi berdasarkan durasi standar paket {packageLabel} dan bersifat perkiraan, waktu selesai aktual dapat berubah menyesuaikan antrean di outlet.
          </p>
        </div>
      </section>

      <div className="hidden lg:block h-px bg-slate-200 w-full" />

      {/* Metode Pembayaran */}
      <section
        id="section-pembayaran"
        aria-labelledby="heading-metode-pembayaran"
        className="min-w-0 bg-white border border-slate-200 rounded-xl p-4 lg:bg-transparent lg:border-0 lg:rounded-none lg:p-0 flex flex-col gap-3"
      >
        <h2
          id="heading-metode-pembayaran"
          className="text-base font-semibold text-slate-900 leading-[22.4px]"
        >
          Metode Pembayaran
        </h2>

        <Segmented
          value={paymentSchedule}
          onChange={onPaymentScheduleChange}
          options={PAYMENT_SCHEDULE_OPTIONS}
          ariaLabel="Status pembayaran awal"
          layoutId="cashier-payment-schedule"
          size="sm"
          className="w-full"
        />

        <div
          role="radiogroup"
          aria-label="Metode pembayaran"
          className={cn(
            'grid grid-cols-3 gap-2 transition-opacity',
            payLater && 'opacity-50 pointer-events-none'
          )}
        >
          {(
            [
              { code: 'CASH', label: 'Tunai', Icon: Banknote },
              { code: 'QRIS', label: 'QRIS', Icon: QrCode },
              { code: 'BCA_TRANSFER', label: 'Transfer BCA', Icon: Landmark },
            ] as const
          ).map(({ code, label, Icon }) => {
            const isSelected = !payLater && paymentMethod === code;
            return (
              <button
                key={code}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={payLater}
                onClick={() => onPaymentMethodChange(code)}
                className={cn(
                  'rounded-lg flex flex-col items-center justify-center gap-1.5 px-2 transition-all',
                  isSelected
                    ? 'bg-brand-50 border-2 border-brand-600 py-[11px]'
                    : 'bg-white border border-slate-300 py-[12px] hover:bg-slate-50'
                )}
              >
                <Icon
                  className={cn(
                    'w-[22px] h-[22px]',
                    isSelected ? 'text-brand-600' : 'text-slate-700'
                  )}
                />
                <span className="text-[13px] font-semibold text-slate-900 leading-[19.5px] whitespace-nowrap">
                  {label}
                </span>
              </button>
            );
          })}
        </div>

        {isFullMode && paymentMethod === 'CASH' && (
          <>
            <div className="flex flex-col">
              <label
                htmlFor="cash-received"
                className="text-[13px] font-semibold text-slate-600 leading-[19.5px] mb-1.5"
              >
                Uang diterima
              </label>
              <Input
                id="cash-received"
                type="text"
                inputMode="numeric"
                value={cashInputText}
                onChange={(e) => onCashInputChange(e.target.value)}
                placeholder="Rp0"
                className="tabular-nums"
                error={cashError}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={pricing.totalPrice <= 0}
                onClick={() => onQuickCashSelect(pricing.totalPrice)}
                className={cn(
                  'h-9 px-3.5 rounded-full border text-[13px] transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed',
                  isExactCashSelected
                    ? 'bg-brand-600 border-brand-600 text-white font-semibold'
                    : 'bg-white border-slate-300 text-slate-600 font-medium hover:bg-slate-50'
                )}
              >
                Uang pas
              </button>

              {quickDenominations.map((denom) => {
                const isSelected = cashReceived === denom;
                return (
                  <button
                    key={denom}
                    type="button"
                    onClick={() => onQuickCashSelect(denom)}
                    className={cn(
                      'h-9 px-3.5 rounded-full border text-[13px] tabular-nums max-w-full break-all transition-all active:scale-[0.98]',
                      isSelected
                        ? 'bg-brand-600 border-brand-600 text-white font-semibold'
                        : 'bg-white border-slate-300 text-slate-600 font-medium hover:bg-slate-50'
                    )}
                  >
                    {formatRupiah(denom)}
                  </button>
                );
              })}
            </div>

            {pricing.totalPrice > 0 && cashReceived >= pricing.totalPrice && (
              <div className="bg-green-100 rounded-lg px-3.5 py-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-w-0">
                <span className="text-sm font-semibold text-green-700 leading-[21px] shrink-0">
                  Kembalian
                </span>
                <span className="text-xl font-bold text-green-700 leading-[30px] tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]">
                  {formatRupiah(cashChange)}
                </span>
              </div>
            )}

            {pricing.totalPrice > 0 && cashReceived > 0 && cashReceived < pricing.totalPrice && (
              <div className="bg-rose-100 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-w-0">
                <span className="text-sm font-semibold text-rose-700 leading-[21px] shrink-0">
                  Kurang bayar
                </span>
                <span className="text-base font-bold text-rose-700 tabular-nums text-right ml-auto max-w-full [overflow-wrap:anywhere]">
                  {formatRupiah(pricing.totalPrice - cashReceived)}
                </span>
              </div>
            )}
          </>
        )}

        {isFullMode && paymentMethod === 'QRIS' && (
          <div className="bg-sky-50 border border-sky-200 rounded-lg px-3.5 py-2.5 text-xs text-sky-800 leading-[18px]">
            Pastikan pelanggan memindai kode QRIS outlet dan nominal transfer tepat{' '}
            <span className="font-semibold tabular-nums">{formatRupiah(pricing.totalPrice)}</span>.
          </div>
        )}

        {isFullMode && paymentMethod === 'BCA_TRANSFER' && (
          <div className="bg-sky-50 border border-sky-200 rounded-lg px-3.5 py-2.5 text-xs text-sky-800 leading-[18px]">
            Verifikasi bukti transfer ke rekening BCA JB Laundry sebesar{' '}
            <span className="font-semibold tabular-nums">{formatRupiah(pricing.totalPrice)}</span>{' '}
            sebelum menerbitkan nota lunas.
          </div>
        )}

        {isDpMode && (
          <>
            <div className="flex flex-col">
              <label
                htmlFor="dp-amount"
                className="text-[13px] font-semibold text-slate-600 leading-[19.5px] mb-1.5"
              >
                Nominal DP dibayar
              </label>
              <Input
                id="dp-amount"
                type="text"
                inputMode="numeric"
                value={dpInputText}
                onChange={(e) => onDpInputChange(e.target.value)}
                placeholder={
                  pricing.totalPrice > 1000
                    ? `Contoh: ${formatRupiah(Math.floor(pricing.totalPrice / 2 / 1000) * 1000)}`
                    : 'Rp0'
                }
                className="tabular-nums"
                error={dpError}
              />
            </div>

            {quickDpPresets.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {quickDpPresets.map((preset) => {
                  const isSelected = dpAmount === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onQuickDpSelect(preset)}
                      className={cn(
                        'h-9 px-3.5 rounded-full border text-[13px] tabular-nums max-w-full break-all transition-all active:scale-[0.98]',
                        isSelected
                          ? 'bg-brand-600 border-brand-600 text-white font-semibold'
                          : 'bg-white border-slate-300 text-slate-600 font-medium hover:bg-slate-50'
                      )}
                    >
                      {formatRupiah(preset)}
                    </button>
                  );
                })}
              </div>
            )}

            {pricing.totalPrice > 0 && dpAmount > 0 && dpAmount < pricing.totalPrice && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-3 flex flex-col gap-1.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-sm font-semibold text-amber-900">
                  <span>Sisa tagihan nanti</span>
                  <span className="tabular-nums">{formatRupiah(pricing.totalPrice - dpAmount)}</span>
                </div>
                <p className="text-xs text-amber-800 leading-[18px]">
                  DP sebesar {formatRupiah(dpAmount)} langsung masuk kas sekarang. Sisa tagihan dapat dilunasi nanti di menu Daftar Pesanan.
                </p>
              </div>
            )}

            {pricing.totalPrice > 0 && dpAmount >= pricing.totalPrice && (
              <div className="bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5 text-xs text-rose-800 leading-[18px]">
                Nominal DP sudah mencapai total tagihan. Pilih{' '}
                <button
                  type="button"
                  onClick={() => onPaymentScheduleChange('FULL')}
                  className="font-bold underline"
                >
                  Bayar lunas
                </button>{' '}
                untuk mencatat pembayaran penuh.
              </div>
            )}
          </>
        )}

        {payLater && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-3 text-xs text-amber-900 leading-[18px]">
            Nota ditandai <span className="font-semibold">Belum Lunas</span> dan masuk daftar piutang untuk dibayar saat pengambilan.
          </div>
        )}
      </section>

      {/* Tombol Aksi Desktop */}
      <div className="hidden lg:flex flex-col gap-2">
        <Button
          variant="primary"
          size="lg"
          disabled={isSubmitting}
          onClick={onSubmit}
          className="w-full"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Menyimpan Transaksi...</span>
            </>
          ) : (
            <>
              <ReceiptText className="w-5 h-5" />
              <span>Simpan &amp; Terbitkan Nota</span>
            </>
          )}
        </Button>

        <Button
          variant="secondary"
          size="md"
          disabled={isSubmitting}
          onClick={onCopyReceipt}
          className="w-full justify-start font-normal text-slate-900"
        >
          {copiedReceipt ? (
            <Check className="w-[18px] h-[18px] text-green-700" />
          ) : (
            <Copy className="w-[18px] h-[18px] text-slate-500" />
          )}
          <span>
            {copiedReceipt
              ? 'Teks nota berhasil disalin!'
              : 'Salin teks nota untuk WhatsApp'}
          </span>
        </Button>
      </div>
    </div>
  );
}

export default OrderSummaryPayment;
