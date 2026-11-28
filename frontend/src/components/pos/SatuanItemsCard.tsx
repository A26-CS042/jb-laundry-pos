import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { Stepper } from '../ui/stepper';
import { cn } from '../../lib/utils';
import { SatuanCatalogItem, ServiceTab } from '../../types/pos';
import { formatRupiah } from '../../utils/format';

export interface SatuanItemsCardProps {
  serviceTab: ServiceTab;
  catalog: SatuanCatalogItem[];
  quantities: Record<string, number>;
  customSatuanText: string;
  customSatuanPrice: number;
  error?: string;
  title?: string;
  sectionId?: string;
  headingId?: string;
  customInputId?: string;
  customLabel?: string;
  customHelperText?: string;
  showTambahanOnKiloan?: boolean;
  onQuantityChange: (itemId: string, nextQty: number) => void;
  onCustomSatuanChange: (raw: string) => void;
}

export function SatuanItemsCard({
  serviceTab,
  catalog,
  quantities,
  customSatuanText,
  customSatuanPrice,
  error,
  title = 'Item Satuan',
  sectionId = 'section-item-satuan',
  headingId = 'heading-item-satuan',
  customInputId = 'custom-satuan-price',
  customLabel = 'Nominal satuan lainnya / manual (opsional)',
  customHelperText = 'Untuk item satuan di luar daftar (karpet, boneka, dll.).',
  showTambahanOnKiloan = true,
  onQuantityChange,
  onCustomSatuanChange,
}: SatuanItemsCardProps): JSX.Element {
  const [showAllMobile, setShowAllMobile] = useState<boolean>(false);

  const totalPresetCount = catalog.reduce((sum, item) => sum + (quantities[item.id] ?? 0), 0);
  const totalBadgeCount = totalPresetCount + (customSatuanPrice > 0 ? 1 : 0);

  return (
    <section
      id={sectionId}
      aria-labelledby={headingId}
      className={cn(
        'bg-white border rounded-xl p-4 lg:p-6 flex flex-col gap-4',
        error ? 'border-rose-400' : 'border-slate-200'
      )}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 id={headingId} className="text-base font-semibold text-slate-900 leading-[22.4px]">
          {title}{' '}
          {showTambahanOnKiloan && serviceTab === 'KILOAN' && (
            <span className="text-sm font-medium text-slate-500">(tambahan)</span>
          )}
        </h2>
        <Badge variant="neutral" className="tabular-nums">
          {totalBadgeCount} item dipilih
        </Badge>
      </div>

      {error && (
        <p className="text-xs font-medium text-rose-600 -mt-1" role="alert">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {catalog.map((item) => {
          const qty = quantities[item.id] ?? 0;
          const isSelected = qty > 0;
          const visibleOnMobile = showAllMobile || Boolean(item.mobileFeatured) || isSelected;

          return (
            <div
              key={item.id}
              className={cn(
                'min-h-[62px] rounded-lg border px-3 py-2.5 items-center justify-between gap-3 transition-colors',
                visibleOnMobile ? 'flex' : 'hidden sm:flex',
                isSelected
                  ? 'bg-brand-50 border-brand-600'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              )}
            >
              <div className="min-w-0 flex flex-col">
                <span className="text-sm font-semibold text-slate-900 leading-[21px] truncate">
                  {item.name}
                </span>
                <span className="text-xs text-slate-500 leading-[18px] tabular-nums">
                  {formatRupiah(item.price)} / item
                </span>
              </div>

              <Stepper
                value={qty}
                onChange={(next) => onQuantityChange(item.id, next)}
                itemLabel={item.name}
              />
            </div>
          );
        })}
      </div>

      {/* Tombol lihat semua item di mobile sesuai mockup Mobile 390 */}
      <div className="sm:hidden flex">
        <button
          type="button"
          onClick={() => setShowAllMobile((prev) => !prev)}
          className="inline-flex items-center gap-1.5 h-9 px-2 -ml-2 rounded-lg text-[13px] font-semibold text-brand-600 hover:bg-brand-50 active:scale-[0.98] transition-all"
        >
          {showAllMobile ? (
            <>
              <ChevronUp className="w-4 h-4" />
              <span>Tampilkan lebih sedikit</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-4 h-4" />
              <span>Lihat semua {catalog.length} item</span>
            </>
          )}
        </button>
      </div>

      {/* Input Nominal Satuan Manual Opsional (CS042-38 / CS042-39) */}
      <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <label
            htmlFor={customInputId}
            className="text-[13px] font-semibold text-slate-700 block"
          >
            {customLabel}
          </label>
          <p className="text-xs text-slate-500 leading-[18px]">
            {customHelperText}
          </p>
        </div>
        <div className="w-full sm:w-[200px] shrink-0">
          <Input
            id={customInputId}
            type="text"
            inputMode="numeric"
            value={customSatuanText}
            onChange={(e) => onCustomSatuanChange(e.target.value)}
            placeholder="Rp0"
            className="tabular-nums"
          />
        </div>
      </div>
    </section>
  );
}

export default SatuanItemsCard;
