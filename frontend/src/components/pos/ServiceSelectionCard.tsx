import React from 'react';
import { Check, Scale, Shirt, Sparkles } from 'lucide-react';
import { Input } from '../ui/input';
import { cn } from '../../lib/utils';
import { KiloanWashMode, ServiceTab, SpeedPackage, TariffCatalog } from '../../types/pos';
import { formatCompactRate, formatRupiah, getRoundedWeightPreview } from '../../utils/format';
import {
  getActiveSpeedPackages,
  getTariffMapForMode,
  isWashModeAvailable,
} from '../../utils/pricing';

export interface ServiceSelectionCardProps {
  serviceTab: ServiceTab;
  washMode: KiloanWashMode;
  speedPackage: SpeedPackage;
  weightInput: string;
  weightError?: string;
  hasTreatment: boolean;
  catalog: TariffCatalog;
  isLoadingTariffs: boolean;
  onServiceTabChange: (tab: ServiceTab) => void;
  onWashModeChange: (mode: KiloanWashMode) => void;
  onSpeedPackageChange: (pkg: SpeedPackage) => void;
  onWeightInputChange: (raw: string) => void;
  onWeightBlur?: () => void;
  onHasTreatmentChange: (checked: boolean) => void;
}

const WASH_OPTIONS: Array<{
  value: KiloanWashMode;
  title: string;
  subtitle: string;
}> = [
  {
    value: 'WASH_ONLY',
    title: 'Cuci Saja',
    subtitle: 'Dicuci & dikeringkan tanpa setrika',
  },
  {
    value: 'IRON_ONLY',
    title: 'Setrika Saja',
    subtitle: 'Pakaian sudah bersih dari rumah',
  },
  {
    value: 'COMPLETE',
    title: 'Cuci + Setrika Lengkap',
    subtitle: 'Dicuci, dikeringkan, disetrika, dilipat',
  },
];

export function ServiceSelectionCard({
  serviceTab,
  washMode,
  speedPackage,
  weightInput,
  weightError,
  hasTreatment,
  catalog,
  isLoadingTariffs,
  onServiceTabChange,
  onWashModeChange,
  onSpeedPackageChange,
  onWeightInputChange,
  onWeightBlur,
  onHasTreatmentChange,
}: ServiceSelectionCardProps): JSX.Element {
  const activeTariffMap = getTariffMapForMode(catalog, washMode);
  const roundedWeightPreview = !weightError ? getRoundedWeightPreview(weightInput) : null;
  const availableWashOptions = WASH_OPTIONS.filter((opt) => isWashModeAvailable(catalog, opt.value));
  const availablePackages = getActiveSpeedPackages(
    catalog,
    serviceTab === 'KILOAN' ? washMode : 'COMPLETE'
  );
  const packageGridClass =
    availablePackages.length === 1
      ? 'grid-cols-1'
      : availablePackages.length === 2
      ? 'grid-cols-2'
      : 'grid-cols-3';

  return (
    <section
      aria-labelledby="heading-layanan"
      className="bg-white border border-slate-200 rounded-xl p-4 lg:p-6 flex flex-col gap-5"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 id="heading-layanan" className="text-base font-semibold text-slate-900 leading-[22.4px]">
          Layanan
        </h2>
        {isLoadingTariffs && (
          <span className="text-xs text-slate-500 leading-[18px]">
            Memuat tarif...
          </span>
        )}
      </div>

      {/* Segmented Control: Kiloan vs Satuan */}
      <div
        role="tablist"
        aria-label="Kategori layanan"
        className="bg-slate-100 p-1 rounded-lg grid grid-cols-2 gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={serviceTab === 'KILOAN'}
          onClick={() => onServiceTabChange('KILOAN')}
          className={cn(
            'h-9 px-3 rounded-[6px] flex items-center justify-center gap-2 text-sm transition-all',
            serviceTab === 'KILOAN'
              ? 'bg-white text-slate-900 font-semibold shadow-sm'
              : 'text-slate-600 font-medium hover:text-slate-900'
          )}
        >
          <Scale className="w-[18px] h-[18px]" />
          <span>Kiloan</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={serviceTab === 'SATUAN'}
          onClick={() => onServiceTabChange('SATUAN')}
          className={cn(
            'h-9 px-3 rounded-[6px] flex items-center justify-center gap-2 text-sm transition-all',
            serviceTab === 'SATUAN'
              ? 'bg-white text-slate-900 font-semibold shadow-sm'
              : 'text-slate-600 font-medium hover:text-slate-900'
          )}
        >
          <Shirt className="w-[18px] h-[18px]" />
          <span>Satuan</span>
        </button>
      </div>

      {/* Jenis Cucian — Stack vertikal: Cuci Saja -> Setrika Saja -> Cuci + Setrika Lengkap */}
      {serviceTab === 'KILOAN' && (
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-slate-600 leading-[19.5px]">
            Jenis cucian
          </span>
          <div
            role="radiogroup"
            aria-label="Jenis cucian"
            className="flex flex-col gap-2.5"
          >
            {availableWashOptions.map((opt) => {
              const isSelected = washMode === opt.value;
              const modeTariff = getTariffMapForMode(catalog, opt.value);
              const modeActivePkgs = getActiveSpeedPackages(catalog, opt.value);
              const minActivePrice = Math.min(
                ...modeActivePkgs.map((pkg) => modeTariff[pkg].pricePerKg)
              );
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onWashModeChange(opt.value)}
                  className={cn(
                    'w-full rounded-lg text-left flex items-center justify-between gap-3 transition-all',
                    isSelected
                      ? 'bg-brand-50 border-2 border-brand-600 px-[13px] py-[11px]'
                      : 'bg-white border border-slate-300 px-[14px] py-[12px] hover:bg-slate-50'
                  )}
                >
                  <span className="flex flex-col gap-0.5 min-w-0">
                    <span className="flex items-center gap-2 w-full">
                      <span
                        className={cn(
                          'w-[18px] h-[18px] rounded-full bg-white shrink-0',
                          isSelected
                            ? 'border-[5px] border-brand-600'
                            : 'border-2 border-slate-300'
                        )}
                      />
                      <span className="text-sm font-semibold text-slate-900 leading-[21px]">
                        {opt.title}
                      </span>
                    </span>
                    <span className="pl-[26px] text-xs text-slate-500 leading-[18px]">
                      {opt.subtitle}
                    </span>
                  </span>

                  <span
                    className={cn(
                      'text-xs font-semibold tabular-nums shrink-0',
                      isSelected ? 'text-brand-600' : 'text-slate-500'
                    )}
                  >
                    Mulai {formatRupiah(minActivePrice)}/kg
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Paket Waktu */}
      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold text-slate-600 leading-[19.5px]">
          Paket waktu
        </span>
        <div
          role="radiogroup"
          aria-label="Paket waktu pengerjaan"
          className={cn('grid gap-2.5 sm:gap-3', packageGridClass)}
        >
          {availablePackages.map((pkgCode) => {
            const tariff = activeTariffMap[pkgCode];
            const isSelected = speedPackage === pkgCode;
            return (
              <button
                key={pkgCode}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => onSpeedPackageChange(pkgCode)}
                className={cn(
                  'rounded-lg text-left flex flex-col gap-0.5 transition-all',
                  isSelected
                    ? 'bg-brand-50 border-2 border-brand-600 px-[9px] py-[9px] sm:px-[13px] sm:py-[11px]'
                    : 'bg-white border border-slate-300 px-[10px] py-[10px] sm:px-[14px] sm:py-[12px] hover:bg-slate-50'
                )}
              >
                <span className="text-sm font-semibold text-slate-900 leading-[21px]">
                  {tariff.label}
                </span>
                <span className="text-xs text-slate-500 leading-[18px]">
                  {tariff.durationLabel}
                </span>
                {serviceTab === 'KILOAN' && (
                  <>
                    <span
                      className={cn(
                        'hidden sm:inline text-sm font-semibold leading-[21px] tabular-nums',
                        isSelected ? 'text-brand-600' : 'text-slate-600'
                      )}
                    >
                      {formatRupiah(tariff.pricePerKg)}/kg
                    </span>
                    <span
                      className={cn(
                        'sm:hidden text-[13px] font-semibold leading-[19.5px] tabular-nums',
                        isSelected ? 'text-brand-600' : 'text-slate-600'
                      )}
                    >
                      {formatCompactRate(tariff.pricePerKg)}
                    </span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Berat Cucian + Layanan Tambahan Treatment (Kiloan) atau Info Satuan */}
      {serviceTab === 'KILOAN' ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row gap-4 items-start">
            <div className="w-full sm:w-[240px] shrink-0 flex flex-col">
              <label
                htmlFor="weight-kg"
                className="text-[13px] font-semibold text-slate-600 leading-[19.5px] mb-1.5"
              >
                Berat cucian
              </label>
              <Input
                id="weight-kg"
                type="text"
                inputMode="decimal"
                value={weightInput}
                onChange={(e) => onWeightInputChange(e.target.value)}
                onBlur={onWeightBlur}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onWeightBlur?.();
                  }
                }}
                placeholder="0,0"
                trailingAddon="kg"
                className="tabular-nums"
                helperText={
                  roundedWeightPreview
                    ? `Dibulatkan otomatis menjadi ${roundedWeightPreview} kg.`
                    : 'Maksimal 50 kg, hingga 2 angka di belakang koma (contoh: 3,25 → 3,2; 3,26 → 3,3).'
                }
                error={weightError}
              />
            </div>

            <div className="flex-1 w-full sm:pt-[26px]">
              <div className="bg-slate-100 rounded-lg px-3 py-2.5 text-xs text-slate-500 leading-[18px]">
                Harga dihitung otomatis dari berat × tarif paket.
              </div>
            </div>
          </div>

          {washMode !== 'IRON_ONLY' && catalog.treatmentActive && (
            <label
              htmlFor="additional-treatment"
              className={cn(
                'rounded-lg border px-3.5 py-3 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors',
                hasTreatment
                  ? 'bg-brand-50 border-brand-600'
                  : 'bg-white border-slate-200 hover:bg-slate-50'
              )}
            >
              <span className="flex items-center gap-3 min-w-0">
                <input
                  id="additional-treatment"
                  type="checkbox"
                  checked={hasTreatment}
                  onChange={(e) => onHasTreatmentChange(e.target.checked)}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    'w-5 h-5 rounded-[5px] flex items-center justify-center shrink-0 transition-colors',
                    hasTreatment
                      ? 'bg-brand-600 border-2 border-brand-600 text-white'
                      : 'bg-white border-2 border-slate-300'
                  )}
                >
                  {hasTreatment && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex flex-col">
                  <span className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                    <span>Treatment Noda / Khusus</span>
                  </span>
                  <span className="text-xs text-slate-500 leading-[18px]">
                    Biaya flat per nota untuk penanganan noda membandel atau bahan khusus.
                  </span>
                </span>
              </span>
              <span className="text-sm font-semibold text-brand-600 tabular-nums shrink-0">
                +{formatRupiah(catalog.treatmentFee)}
              </span>
            </label>
          )}
        </div>
      ) : (
        <div className="bg-slate-100 rounded-lg px-3.5 py-3 text-xs text-slate-600 leading-[18px]">
          Pesanan khusus satuan dihitung berdasarkan item yang dipilih atau nominal satuan manual pada daftar{' '}
          <span className="font-semibold text-slate-800">Item Satuan</span> di bawah.
        </div>
      )}
    </section>
  );
}

export default ServiceSelectionCard;
