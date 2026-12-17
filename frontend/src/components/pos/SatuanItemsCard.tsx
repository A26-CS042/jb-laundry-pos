import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { Segmented } from '../ui/segmented';
import { Stepper } from '../ui/stepper';
import { cn } from '../../lib/utils';
import {
  SatuanCatalogItem,
  SatuanItemInputState,
  SatuanSizeCode,
  SelectedSatuanItem,
  ServiceTab,
  SpreiType,
} from '../../types/pos';
import { formatRupiah, parseRupiahInput } from '../../utils/format';
import {
  formatThousandsId,
  SATUAN_SIZE_OPTIONS,
  SPREI_TYPE_OPTIONS,
} from '../../utils/pricing';

export interface SatuanItemFieldError {
  price?: string;
  size?: string;
}

export interface SatuanItemsCardProps {
  serviceTab: ServiceTab;
  catalog: SatuanCatalogItem[];
  entries: Record<string, SatuanItemInputState>;
  selectedItems: SelectedSatuanItem[];
  sectionSubtotal: number;
  error?: string;
  itemErrors?: Record<string, SatuanItemFieldError>;
  title?: string;
  subtitle?: string;
  summaryTitle?: string;
  sectionId?: string;
  headingId?: string;
  showTambahanOnKiloan?: boolean;
  onEntryChange: (itemId: string, patch: Partial<SatuanItemInputState>) => void;
}

export function SatuanItemsCard({
  serviceTab,
  catalog,
  entries,
  selectedItems,
  sectionSubtotal,
  error,
  itemErrors,
  title = 'Item satuan',
  subtitle = 'Harga diketik manual per item, sesuai bahan dan ukuran.',
  summaryTitle = 'Ringkasan nota',
  sectionId = 'section-item-satuan',
  headingId = 'heading-item-satuan',
  showTambahanOnKiloan = true,
  onEntryChange,
}: SatuanItemsCardProps): JSX.Element {
  const [showAllMobile, setShowAllMobile] = useState<boolean>(false);

  const totalItemCount = catalog.reduce(
    (sum, item) => sum + (entries[item.id]?.quantity ?? 0),
    0
  );

  return (
    <section
      id={sectionId}
      aria-labelledby={headingId}
      className={cn(
        'bg-white border rounded-2xl p-4 lg:p-6 flex flex-col gap-3',
        error ? 'border-rose-400' : 'border-slate-200'
      )}
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 id={headingId} className="text-lg font-bold text-ink leading-snug">
            {title}{' '}
            {showTambahanOnKiloan && serviceTab === 'KILOAN' && (
              <span className="text-sm font-medium text-ink-3">(tambahan)</span>
            )}
          </h2>
          <Badge variant="neutral" className="tabular-nums">
            {totalItemCount} item dipilih
          </Badge>
        </div>
        <p className="text-sm text-ink-3 leading-snug">{subtitle}</p>
      </div>

      {error && (
        <p className="text-xs font-medium text-rose-600" role="alert">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        {catalog.map((item) => {
          const entry = entries[item.id];
          const qty = entry?.quantity ?? 0;
          const isSelected = qty > 0;
          const visibleOnMobile = showAllMobile || Boolean(item.mobileFeatured) || isSelected;
          const fieldErr = itemErrors?.[item.id];
          const priceInputId = `${sectionId}-${item.id}-price`;
          const pillowInputId = `${sectionId}-${item.id}-pillow`;

          return (
            <div
              key={item.id}
              className={cn(
                'rounded-inset border bg-white px-4 py-3.5 flex-col gap-2.5 transition-colors',
                visibleOnMobile ? 'flex' : 'hidden sm:flex',
                isSelected
                  ? 'border-brand-600 ring-1 ring-brand-600/15'
                  : 'border-slate-200 hover:border-slate-300'
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-[15px] font-semibold text-ink leading-snug truncate">
                  {item.name}
                </span>

                <Stepper
                  value={qty}
                  onChange={(next) =>
                    onEntryChange(item.id, {
                      quantity: next,
                      ...(item.kind === 'sprei' && next > 0
                        ? { spreiType: entry?.spreiType ?? 'BIASA' }
                        : {}),
                    })
                  }
                  itemLabel={item.name}
                />
              </div>

              {item.kind === 'sprei' && (
                <>
                  <div className="flex flex-col gap-1">
                    <span className="text-[13px] font-semibold text-ink-2">Jenis sprei</span>
                    <Segmented<SpreiType>
                      value={entry?.spreiType ?? 'BIASA'}
                      onChange={(val) => onEntryChange(item.id, { spreiType: val })}
                      options={SPREI_TYPE_OPTIONS}
                      ariaLabel={`Jenis sprei ${item.name}`}
                      size="sm"
                      className="w-full bg-canvas"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor={pillowInputId}
                      className="text-[13px] font-semibold text-ink-2"
                    >
                      Jumlah Sarung Bantal
                    </label>
                    <Input
                      id={pillowInputId}
                      type="text"
                      inputMode="numeric"
                      value={entry?.pillowcaseCountText ?? ''}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '');
                        onEntryChange(item.id, { pillowcaseCountText: digits });
                      }}
                      placeholder="0"
                      className="font-semibold tabular-nums"
                    />
                  </div>
                </>
              )}

              {item.kind === 'sized' && (
                <div className="flex flex-col gap-1">
                  <span className="text-[13px] font-semibold text-ink-2">Ukuran</span>
                  <Segmented<SatuanSizeCode>
                    value={(entry?.size ?? '') as SatuanSizeCode}
                    onChange={(val) => onEntryChange(item.id, { size: val })}
                    options={SATUAN_SIZE_OPTIONS}
                    ariaLabel={`Ukuran ${item.name}`}
                    size="sm"
                    className="w-full bg-canvas"
                  />
                  {fieldErr?.size && (
                    <p className="text-caption font-semibold text-danger" role="alert">
                      {fieldErr.size}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-1">
                <label
                  htmlFor={priceInputId}
                  className="text-[13px] font-semibold text-ink-2"
                >
                  Harga per item
                </label>
                <Input
                  id={priceInputId}
                  type="text"
                  inputMode="numeric"
                  leadingIcon={<span className="text-sm font-semibold text-ink-3">Rp</span>}
                  value={entry?.priceText ?? ''}
                  onChange={(e) => {
                    const numeric = parseRupiahInput(e.target.value);
                    onEntryChange(item.id, {
                      unitPrice: numeric,
                      priceText: formatThousandsId(numeric),
                      ...(numeric > 0 && qty === 0
                        ? {
                            quantity: 1,
                            ...(item.kind === 'sprei'
                              ? { spreiType: entry?.spreiType ?? 'BIASA' }
                              : {}),
                          }
                        : {}),
                    });
                  }}
                  placeholder="Ketik harga"
                  className="font-semibold tabular-nums"
                  error={fieldErr?.price}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Tombol lihat semua item di mobile */}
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

      {/* Ringkasan nota inline (Figma Input satuan kasir v2) */}
      {selectedItems.length > 0 && (
        <div className="rounded-inset bg-canvas px-4 py-3.5 flex flex-col gap-2 text-ink">
          <p className="text-sm font-semibold text-ink">{summaryTitle}</p>
          {selectedItems.map((entry) => (
            <div
              key={entry.item.id}
              className="flex items-center justify-between gap-3 text-sm leading-snug"
            >
              <span className="text-ink min-w-0">
                {entry.quantity > 1 ? `${entry.quantity} × ${entry.item.name}` : entry.item.name}
              </span>
              <span className="font-semibold tabular-nums text-ink shrink-0">
                {formatRupiah(entry.subtotal)}
              </span>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-3 pt-1">
            <span className="text-base font-bold text-ink">Total</span>
            <span className="text-2xl font-extrabold tabular-nums text-ink leading-none">
              {formatRupiah(sectionSubtotal)}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

export default SatuanItemsCard;
