import React from 'react';
import { AlertTriangle, Loader2, Phone, User, UserCheck } from 'lucide-react';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { ChurnRiskLevel, CustomerPhoneChurnRiskData } from '../../types/pos';
import { cn } from '../../lib/utils';

export interface CustomerCardProps {
  customerName: string;
  customerPhone: string;
  repeatOrderCount: number;
  customerChurnProfile?: CustomerPhoneChurnRiskData | null;
  isCheckingCustomer?: boolean;
  nameError?: string;
  phoneError?: string;
  onNameChange: (value: string) => void;
  onPhoneChange: (value: string) => void;
  onPhoneBlur?: () => void;
  onApplySuggestedName?: (name: string) => void;
}

function normalizeRiskLevel(raw?: string | null): ChurnRiskLevel {
  const upper = (raw || 'LOW').toUpperCase();
  if (upper === 'HIGH') return 'HIGH';
  if (upper === 'MEDIUM') return 'MEDIUM';
  return 'LOW';
}

export function CustomerCard({
  customerName,
  customerPhone,
  repeatOrderCount,
  customerChurnProfile,
  isCheckingCustomer = false,
  nameError,
  phoneError,
  onNameChange,
  onPhoneChange,
  onPhoneBlur,
  onApplySuggestedName,
}: CustomerCardProps): JSX.Element {
  const showRepeatBadge = repeatOrderCount > 0;
  const showNewBadge =
    !showRepeatBadge && (customerName.trim().length > 0 || customerPhone.trim().length > 0);

  const prediction = customerChurnProfile?.prediction ?? null;
  const riskLevel = prediction ? normalizeRiskLevel(prediction.risk_level) : null;
  const churnPercent = prediction ? Math.round((prediction.churn_probability ?? 0) * 100) : null;
  const showSuggestedName =
    Boolean(customerChurnProfile && !customerChurnProfile.is_new_customer) &&
    !customerName.trim() &&
    Boolean(customerChurnProfile?.customer_name) &&
    Boolean(onApplySuggestedName);
  const showRetentionHint =
    Boolean(customerChurnProfile && !customerChurnProfile.is_new_customer) &&
    Boolean(prediction) &&
    (riskLevel === 'HIGH' || riskLevel === 'MEDIUM');

  return (
    <section
      aria-labelledby="heading-data-pelanggan"
      className="bg-white border border-slate-200 rounded-xl p-4 lg:p-6 flex flex-col gap-4"
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2
          id="heading-data-pelanggan"
          className="text-base font-semibold text-slate-900 leading-[22.4px]"
        >
          Data Pelanggan
        </h2>
        <div className="flex items-center gap-1.5 flex-wrap">
          {isCheckingCustomer ? (
            <Badge variant="neutral">
              <span className="inline-flex items-center gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Memeriksa riwayat...</span>
              </span>
            </Badge>
          ) : customerChurnProfile ? (
            customerChurnProfile.is_new_customer ? (
              <Badge variant="neutral">Pelanggan baru</Badge>
            ) : (
              <>
                <Badge variant="info">
                  Pelanggan lama · {customerChurnProfile.order_count} transaksi
                </Badge>
                {prediction && riskLevel && churnPercent !== null && (
                  <Badge
                    variant={
                      riskLevel === 'HIGH'
                        ? 'danger'
                        : riskLevel === 'MEDIUM'
                        ? 'warning'
                        : 'success'
                    }
                  >
                    Risiko Churn {riskLevel} · {churnPercent}%
                  </Badge>
                )}
                {prediction?.is_fallback && <Badge variant="neutral">Fallback</Badge>}
              </>
            )
          ) : showRepeatBadge ? (
            <Badge variant="info">Pelanggan lama · {repeatOrderCount} transaksi</Badge>
          ) : showNewBadge ? (
            <Badge variant="neutral">Pelanggan baru</Badge>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col">
          <label
            htmlFor="customer-name"
            className="text-[13px] font-semibold text-slate-600 leading-[19.5px] mb-1.5"
          >
            Nama pelanggan
          </label>
          <Input
            id="customer-name"
            value={customerName}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="Contoh: Budi Santoso"
            autoComplete="name"
            leadingIcon={<User className="w-[18px] h-[18px]" />}
            error={nameError}
          />
        </div>

        <div className="flex flex-col">
          <label
            htmlFor="customer-phone"
            className="text-[13px] font-semibold text-slate-600 leading-[19.5px] mb-1.5"
          >
            No. WhatsApp (untuk kirim nota)
          </label>
          <Input
            id="customer-phone"
            type="tel"
            inputMode="tel"
            value={customerPhone}
            onChange={(e) => onPhoneChange(e.target.value)}
            onBlur={onPhoneBlur}
            placeholder="0812-0000-0001"
            autoComplete="tel"
            leadingIcon={<Phone className="w-[18px] h-[18px]" />}
            helperText="Wajib diawali 08 (contoh: 0812-3456-7890). Nota dikirim lewat wa.me."
            error={phoneError}
          />
        </div>
      </div>

      {showSuggestedName && customerChurnProfile?.customer_name && onApplySuggestedName && (
        <div className="rounded-lg border border-brand-200 bg-brand-50/70 px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0 text-brand-900">
            <UserCheck className="w-4 h-4 text-brand-600 shrink-0" />
            <span className="truncate">
              Nomor terdaftar atas nama{' '}
              <strong className="font-semibold">{customerChurnProfile.customer_name}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => onApplySuggestedName(customerChurnProfile.customer_name ?? '')}
            className="shrink-0 h-7 px-2.5 rounded-md bg-white border border-brand-200 text-brand-700 font-semibold hover:bg-brand-100/60 transition-colors"
          >
            Isi Nama
          </button>
        </div>
      )}

      {showRetentionHint && prediction && customerChurnProfile?.rfm && (
        <div
          className={cn(
            'rounded-lg border px-3 py-2.5 flex items-start gap-2 text-xs leading-[18px]',
            riskLevel === 'HIGH'
              ? 'border-rose-200 bg-rose-50 text-rose-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          )}
        >
          <AlertTriangle
            className={cn(
              'w-4 h-4 shrink-0 mt-0.5',
              riskLevel === 'HIGH' ? 'text-rose-600' : 'text-amber-600'
            )}
          />
          <div className="min-w-0">
            <p className="font-semibold">
              Terakhir transaksi {customerChurnProfile.rfm.recency_hari} hari lalu
              {prediction.is_fallback ? ' · (fallback lokal)' : ''}
            </p>
            <p className="opacity-90">{prediction.recommended_action}</p>
          </div>
        </div>
      )}
    </section>
  );
}

export default CustomerCard;
