import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Edit3, Loader2, RefreshCw } from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { Button } from '../components/ui/button';
import { Drawer } from '../components/ui/drawer';
import { Input } from '../components/ui/input';
import { Segmented } from '../components/ui/segmented';
import { Skeleton, SkeletonRegion } from '../components/ui/skeleton';
import { StatusDot } from '../components/ui/status';
import { useApp } from '../context/AppContext';
import { ApiErrorShape } from '../lib/axios';
import { cn } from '../lib/utils';
import {
  fetchManagedServices,
  ManagedServiceItem,
  RoundingSettingsData,
  RoundingUnitOption,
  updateRoundingSettings,
  updateServiceTariff,
  UpdateServiceTariffPayload,
} from '../services/posApi';
import { RoundingMode } from '../types/pos';
import { formatRupiah } from '../utils/format';
import { roundPriceToRule } from '../utils/pricing';

const NON_DEACTIVATABLE_KEYS = new Set<string>([
  'LAUNDRY_TYPE:REGULER',
  'LAUNDRY_TYPE:KHUSUS',
  'ADDITIONAL_SERVICE:TIDAK_ADA',
  'ADDITIONAL_SERVICE:LAINNYA',
]);

const ZERO_PRICE_LOCKED_KEYS = new Set<string>([
  'LAUNDRY_TYPE:KHUSUS',
  'ADDITIONAL_SERVICE:TIDAK_ADA',
]);

const ROUNDING_MODE_OPTIONS: ReadonlyArray<{ value: RoundingMode; label: string }> = [
  { value: 'NEAREST', label: 'Terdekat' },
  { value: 'FLOOR', label: 'Bulatkan ke bawah' },
];

const ROUNDING_UNIT_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '1', label: 'Rp1' },
  { value: '100', label: 'Rp100' },
  { value: '500', label: 'Rp500' },
  { value: '1000', label: 'Rp1.000' },
];

const SERVICE_STATUS_OPTIONS: ReadonlyArray<{ value: 'ACTIVE' | 'INACTIVE'; label: string }> = [
  { value: 'ACTIVE', label: 'Aktif' },
  { value: 'INACTIVE', label: 'Nonaktif' },
];

const TARIFF_CACHE_TTL_MS = 5 * 60 * 1000;
const VALID_ROUNDING_UNITS: readonly RoundingUnitOption[] = [1, 100, 500, 1000];

let tariffSettingsCache: {
  laundryTypes: ManagedServiceItem[];
  additionalServices: ManagedServiceItem[];
  rounding: RoundingSettingsData;
  fetchedAt: number;
} | null = null;

function getFreshTariffCache() {
  if (tariffSettingsCache && Date.now() - tariffSettingsCache.fetchedAt < TARIFF_CACHE_TTL_MS) {
    return tariffSettingsCache;
  }
  return null;
}

function toRoundingSettings(rounding: { mode: RoundingMode; unit: number }): RoundingSettingsData {
  return {
    price_rounding_mode: rounding.mode === 'FLOOR' ? 'FLOOR' : 'NEAREST',
    price_rounding_unit: VALID_ROUNDING_UNITS.includes(rounding.unit as RoundingUnitOption)
      ? (rounding.unit as RoundingUnitOption)
      : 1000,
  };
}

type DrawerFieldKey = 'name' | 'price' | 'default_duration_hours' | 'is_active';
type DrawerErrors = Partial<Record<DrawerFieldKey, string>>;

function getTariffKey(item: Pick<ManagedServiceItem, 'dimension' | 'code'>): string {
  return `${item.dimension}:${item.code}`;
}

function formatDurationLabel(hours: number | null): string | null {
  if (!hours || hours <= 0) {
    return null;
  }
  if (hours >= 48 && hours % 24 === 0) {
    return `Estimasi ${hours / 24} hari (${hours} jam)`;
  }
  return `Estimasi ${hours} jam`;
}

function getDimensionLabel(dimension: ManagedServiceItem['dimension']): string {
  return dimension === 'LAUNDRY_TYPE'
    ? 'Jenis Laundry (Kiloan)'
    : 'Layanan Tambahan & Setrika';
}

function formatServicePriceLabel(item: ManagedServiceItem): string {
  const key = getTariffKey(item);
  if (ZERO_PRICE_LOCKED_KEYS.has(key)) {
    return 'Rp0 · Harga tetap';
  }
  const unitLabel = item.pricing_unit === 'PER_KG' ? '/kg' : '/nota';
  return `${formatRupiah(item.price)}${unitLabel}`;
}

interface ServiceListCardProps {
  title: string;
  subtitle: string;
  items: ManagedServiceItem[];
  togglingId: string | null;
  onToggleActive: (item: ManagedServiceItem) => void;
  onEdit: (item: ManagedServiceItem) => void;
}

function ServiceListCard({
  title,
  subtitle,
  items,
  togglingId,
  onToggleActive,
  onEdit,
}: ServiceListCardProps): JSX.Element {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div>
        <h2 className="text-section font-bold text-ink">{title}</h2>
        <p className="mt-0.5 text-ui text-ink-3">{subtitle}</p>
      </div>

      <div className="overflow-hidden rounded-surface border border-transparent bg-white shadow-ring">
        <ul className="divide-y divide-ink/[0.08]">
          {items.map((item) => {
            const tariffKey = getTariffKey(item);
            const isBaseLocked = NON_DEACTIVATABLE_KEYS.has(tariffKey);
            const isBusy = togglingId === item.id;

            return (
              <li
                key={item.id}
                className={cn(
                  'flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6',
                  !item.is_active && 'bg-canvas/45'
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <p className={cn('text-body font-bold', item.is_active ? 'text-ink' : 'text-ink-2')}>
                      {item.name}
                    </p>
                    {isBaseLocked && (
                      <span className="text-caption font-medium text-ink-3">· Layanan utama</span>
                    )}
                  </div>
                  <p className="mt-1 text-ui tabular-nums text-ink-2">
                    <span className="font-bold text-ink">{formatServicePriceLabel(item)}</span>
                    {(() => {
                      const durationText = formatDurationLabel(item.default_duration_hours);
                      if (!durationText) return null;
                      return (
                        <>
                          <span className="mx-2 text-ink-3">·</span>
                          <span className="text-ink-3">{durationText}</span>
                        </>
                      );
                    })()}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                  <StatusDot tone={item.is_active ? 'ready' : 'neutral'}>
                    {item.is_active ? 'Aktif' : 'Nonaktif'}
                  </StatusDot>

                  <div className="flex items-center gap-2">
                    {isBaseLocked ? (
                      <span className="px-2 text-caption font-semibold text-ink-3">Wajib aktif</span>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => onToggleActive(item)}
                      >
                        {isBusy && <Loader2 aria-hidden="true" className="animate-spin" />}
                        <span>{item.is_active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                      </Button>
                    )}

                    <Button variant="outline" size="sm" onClick={() => onEdit(item)}>
                      <Edit3 aria-hidden="true" />
                      <span>Ubah</span>
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

export function TariffSettingsPage(): JSX.Element {
  const { pushToast } = useApp();

  const initialCache = getFreshTariffCache();

  const [laundryTypes, setLaundryTypes] = useState<ManagedServiceItem[]>(
    () => initialCache?.laundryTypes ?? []
  );
  const [additionalServices, setAdditionalServices] = useState<ManagedServiceItem[]>(
    () => initialCache?.additionalServices ?? []
  );
  const [savedRounding, setSavedRounding] = useState<RoundingSettingsData>(
    () =>
      initialCache?.rounding ?? {
        price_rounding_mode: 'NEAREST',
        price_rounding_unit: 1000,
      }
  );
  const [draftRounding, setDraftRounding] = useState<RoundingSettingsData>(
    () =>
      initialCache?.rounding ?? {
        price_rounding_mode: 'NEAREST',
        price_rounding_unit: 1000,
      }
  );

  const [isLoading, setIsLoading] = useState<boolean>(() => !initialCache);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isSavingRounding, setIsSavingRounding] = useState<boolean>(false);
  const [roundingError, setRoundingError] = useState<string | null>(null);

  const [togglingId, setTogglingId] = useState<string | null>(null);

  // State Drawer edit tarif layanan
  const [editingItem, setEditingItem] = useState<ManagedServiceItem | null>(null);
  const [draftName, setDraftName] = useState<string>('');
  const [draftPriceText, setDraftPriceText] = useState<string>('');
  const [draftSlaText, setDraftSlaText] = useState<string>('');
  const [draftActive, setDraftActive] = useState<boolean>(true);
  const [drawerErrors, setDrawerErrors] = useState<DrawerErrors>({});
  const [drawerGeneralError, setDrawerGeneralError] = useState<string | null>(null);
  const [isSavingService, setIsSavingService] = useState<boolean>(false);

  const loadAll = useCallback(async (isManualRefresh = false): Promise<void> => {
    if (!isManualRefresh) {
      const cached = getFreshTariffCache();
      if (cached) {
        setLaundryTypes(cached.laundryTypes);
        setAdditionalServices(cached.additionalServices);
        setSavedRounding(cached.rounding);
        setDraftRounding(cached.rounding);
        setIsLoading(false);
        setLoadError(null);
        setRoundingError(null);
        return;
      }
    }

    if (isManualRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setLoadError(null);
    setRoundingError(null);

    try {
      // Endpoint GET /services?include_inactive=true sudah menyertakan rounding sehingga tidak perlu request ganda ke /settings
      const servicesRes = await fetchManagedServices();
      const rounding = toRoundingSettings(servicesRes.rounding);
      tariffSettingsCache = {
        laundryTypes: servicesRes.laundryTypes,
        additionalServices: servicesRes.additionalServices,
        rounding,
        fetchedAt: Date.now(),
      };
      setLaundryTypes(servicesRes.laundryTypes);
      setAdditionalServices(servicesRes.additionalServices);
      setSavedRounding(rounding);
      setDraftRounding(rounding);
    } catch (err: unknown) {
      const apiErr = err as ApiErrorShape;
      if (apiErr?.statusCode === 401) return;
      setLoadError(apiErr?.message || 'Gagal memuat katalog tarif dan pengaturan pembulatan.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const applyServiceUpdateLocally = useCallback((updated: ManagedServiceItem) => {
    if (updated.dimension === 'LAUNDRY_TYPE') {
      setLaundryTypes((prev) => {
        const next = prev.map((item) => (item.id === updated.id ? updated : item));
        if (tariffSettingsCache) {
          tariffSettingsCache = { ...tariffSettingsCache, laundryTypes: next, fetchedAt: Date.now() };
        }
        return next;
      });
    } else {
      setAdditionalServices((prev) => {
        const next = prev.map((item) => (item.id === updated.id ? updated : item));
        if (tariffSettingsCache) {
          tariffSettingsCache = { ...tariffSettingsCache, additionalServices: next, fetchedAt: Date.now() };
        }
        return next;
      });
    }
  }, []);

  const handleToggleActive = async (item: ManagedServiceItem): Promise<void> => {
    if (togglingId) return;
    setTogglingId(item.id);
    try {
      const targetActive = !item.is_active;
      const res = await updateServiceTariff(item.id, { is_active: targetActive });
      applyServiceUpdateLocally(res.data);
      pushToast(
        'success',
        targetActive ? 'Layanan diaktifkan' : 'Layanan dinonaktifkan',
        `${res.data.name} kini berstatus ${targetActive ? 'Aktif' : 'Nonaktif'}.`
      );
    } catch (err: unknown) {
      const apiErr = err as ApiErrorShape;
      if (apiErr?.statusCode === 401) return;
      pushToast(
        'error',
        'Gagal memperbarui status layanan',
        apiErr?.message || 'Terjadi kesalahan saat mengubah status layanan.'
      );
    } finally {
      setTogglingId(null);
    }
  };

  const openEditDrawer = (item: ManagedServiceItem): void => {
    setEditingItem(item);
    setDraftName(item.name);
    setDraftPriceText(String(item.price));
    setDraftSlaText(
      item.default_duration_hours !== null && item.default_duration_hours > 0
        ? String(item.default_duration_hours)
        : ''
    );
    setDraftActive(item.is_active);
    setDrawerErrors({});
    setDrawerGeneralError(null);
  };

  const closeEditDrawer = (): void => {
    if (isSavingService) return;
    setEditingItem(null);
  };

  const isRoundingDirty =
    draftRounding.price_rounding_mode !== savedRounding.price_rounding_mode ||
    draftRounding.price_rounding_unit !== savedRounding.price_rounding_unit;

  const roundingRulePreview = useMemo(
    () => ({
      mode: draftRounding.price_rounding_mode,
      unit: draftRounding.price_rounding_unit,
    }),
    [draftRounding]
  );

  const handleSaveRounding = async (): Promise<void> => {
    if (!isRoundingDirty || isSavingRounding) return;
    setIsSavingRounding(true);
    setRoundingError(null);
    try {
      const payload: Partial<RoundingSettingsData> = {};
      if (draftRounding.price_rounding_mode !== savedRounding.price_rounding_mode) {
        payload.price_rounding_mode = draftRounding.price_rounding_mode;
      }
      if (draftRounding.price_rounding_unit !== savedRounding.price_rounding_unit) {
        payload.price_rounding_unit = draftRounding.price_rounding_unit;
      }
      const res = await updateRoundingSettings(payload);
      if (tariffSettingsCache) {
        tariffSettingsCache = {
          ...tariffSettingsCache,
          rounding: res.data,
          fetchedAt: Date.now(),
        };
      }
      setSavedRounding(res.data);
      setDraftRounding(res.data);
      pushToast('success', 'Pengaturan pembulatan disimpan', res.message);
    } catch (err: unknown) {
      const apiErr = err as ApiErrorShape;
      if (apiErr?.statusCode === 401) return;
      setRoundingError(apiErr?.message || 'Gagal menyimpan pengaturan pembulatan.');
    } finally {
      setIsSavingRounding(false);
    }
  };

  const editingKey = editingItem ? getTariffKey(editingItem) : '';
  const isEditingPriceLocked = ZERO_PRICE_LOCKED_KEYS.has(editingKey);
  const isEditingBaseLocked = NON_DEACTIVATABLE_KEYS.has(editingKey);

  const drawerDiffPayload = useMemo((): UpdateServiceTariffPayload => {
    if (!editingItem) return {};
    const payload: UpdateServiceTariffPayload = {};
    const trimmedName = draftName.trim();
    if (trimmedName !== editingItem.name) {
      payload.name = trimmedName;
    }
    if (!isEditingPriceLocked) {
      const parsedPrice = Number(draftPriceText.trim());
      if (Number.isFinite(parsedPrice) && parsedPrice !== editingItem.price) {
        payload.price = parsedPrice;
      }
    }
    const trimmedSla = draftSlaText.trim();
    const parsedSla = trimmedSla === '' ? null : Number(trimmedSla);
    if (
      (parsedSla === null && editingItem.default_duration_hours !== null) ||
      (parsedSla !== null &&
        Number.isFinite(parsedSla) &&
        parsedSla !== editingItem.default_duration_hours)
    ) {
      payload.default_duration_hours = parsedSla;
    }
    if (!isEditingBaseLocked && draftActive !== editingItem.is_active) {
      payload.is_active = draftActive;
    }
    return payload;
  }, [
    editingItem,
    draftName,
    draftPriceText,
    draftSlaText,
    draftActive,
    isEditingPriceLocked,
    isEditingBaseLocked,
  ]);

  const isDrawerDirty = Object.keys(drawerDiffPayload).length > 0;

  const validateDrawerForm = (): DrawerErrors => {
    if (!editingItem) return {};
    const errors: DrawerErrors = {};
    const trimmedName = draftName.trim();
    if (trimmedName.length < 3 || trimmedName.length > 100) {
      errors.name = 'Nama layanan harus 3–100 karakter.';
    }

    if (!isEditingPriceLocked) {
      const rawPrice = draftPriceText.trim();
      if (!/^\d+$/.test(rawPrice)) {
        errors.price = 'Harga harus berupa angka Rupiah tanpa desimal.';
      } else {
        const numericPrice = Number(rawPrice);
        if (editingItem.pricing_unit === 'PER_KG') {
          if (numericPrice < 500 || numericPrice > 500000) {
            errors.price = 'Harga layanan per kg harus antara Rp500 hingga Rp500.000.';
          }
        } else if (numericPrice < 0 || numericPrice > 1000000) {
          errors.price = 'Harga layanan per nota harus antara Rp0 hingga Rp1.000.000.';
        }
      }
    }

    const rawSla = draftSlaText.trim();
    if (rawSla !== '') {
      if (!/^\d+$/.test(rawSla)) {
        errors.default_duration_hours = 'Lama pengerjaan harus berupa angka bulat (jam) atau dikosongkan.';
      } else {
        const numericSla = Number(rawSla);
        if (numericSla < 1 || numericSla > 720) {
          errors.default_duration_hours = 'Lama pengerjaan harus antara 1 hingga 720 jam.';
        }
      }
    }

    return errors;
  };

  const handleSaveDrawer = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!editingItem || isSavingService) return;

    const clientErrors = validateDrawerForm();
    if (Object.keys(clientErrors).length > 0) {
      setDrawerErrors(clientErrors);
      setDrawerGeneralError(null);
      return;
    }

    if (!isDrawerDirty) {
      setEditingItem(null);
      return;
    }

    setIsSavingService(true);
    setDrawerErrors({});
    setDrawerGeneralError(null);

    try {
      const res = await updateServiceTariff(editingItem.id, drawerDiffPayload);
      applyServiceUpdateLocally(res.data);
      setEditingItem(null);
      pushToast('success', 'Tarif layanan diperbarui', res.message);
    } catch (err: unknown) {
      const apiErr = err as ApiErrorShape;
      if (apiErr?.statusCode === 401) return;
      const mappedErrors: DrawerErrors = {};
      if (Array.isArray(apiErr?.errors)) {
        for (const item of apiErr.errors) {
          if (
            item.field &&
            item.message &&
            (item.field === 'name' ||
              item.field === 'price' ||
              item.field === 'default_duration_hours' ||
              item.field === 'is_active')
          ) {
            mappedErrors[item.field] = item.message;
          }
        }
      }
      setDrawerErrors(mappedErrors);
      setDrawerGeneralError(apiErr?.message || 'Gagal memperbarui tarif layanan.');
    } finally {
      setIsSavingService(false);
    }
  };

  const activeServiceCount =
    laundryTypes.filter((item) => item.is_active).length +
    additionalServices.filter((item) => item.is_active).length;
  const totalServiceCount = laundryTypes.length + additionalServices.length;

  return (
    <AppShell
      pageTitle="Tarif & Pengaturan"
      pageSubtitle={
        totalServiceCount > 0
          ? `${activeServiceCount} dari ${totalServiceCount} layanan aktif · khusus Pemilik`
          : 'Kelola harga, status layanan, dan pembulatan kasir'
      }
      headerRight={
        <Button
          variant="secondary"
          disabled={isLoading || isRefreshing}
          onClick={() => void loadAll(true)}
        >
          <RefreshCw
            aria-hidden="true"
            className={cn((isLoading || isRefreshing) && 'motion-safe:animate-spin')}
          />
          <span>Refresh</span>
        </Button>
      }
      mobileHeaderRight={
        <button
          type="button"
          disabled={isLoading || isRefreshing}
          onClick={() => void loadAll(true)}
          aria-label="Refresh daftar tarif"
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors duration-150 ease-out hover:bg-white disabled:opacity-45 [&_svg]:size-5"
        >
          <RefreshCw className={cn((isLoading || isRefreshing) && 'motion-safe:animate-spin')} />
        </button>
      }
    >
      {isLoading ? (
        <SkeletonRegion label="Memuat daftar tarif dan pengaturan" className="flex flex-col gap-6">
          <div className="rounded-surface bg-white p-6 shadow-ring">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="mt-3 h-11 w-full max-w-md" />
          </div>
          <div className="rounded-surface bg-white p-6 shadow-ring">
            <Skeleton className="h-5 w-40" />
            <div className="mt-4 flex flex-col gap-4">
              {[0, 1, 2, 3].map((row) => (
                <div key={row} className="flex items-center justify-between gap-4">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-9 w-28 rounded-full" />
                </div>
              ))}
            </div>
          </div>
        </SkeletonRegion>
      ) : loadError ? (
        <div className="rounded-surface bg-white p-8 text-center shadow-ring">
          <AlertCircle aria-hidden="true" className="mx-auto size-7 text-danger" />
          <p className="mt-3 text-section font-bold text-ink">Gagal memuat pengaturan tarif</p>
          <p className="mx-auto mt-1 max-w-[46ch] text-ui text-ink-3">{loadError}</p>
          <Button variant="secondary" onClick={() => void loadAll(false)} className="mt-5">
            <RefreshCw aria-hidden="true" />
            <span>Muat ulang</span>
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {/* Pengaturan Pembulatan Kasir */}
          <section aria-labelledby="heading-rounding" className="flex flex-col gap-3">
            <div>
              <h2 id="heading-rounding" className="text-section font-bold text-ink">
                Pembulatan harga kasir
              </h2>
              <p className="mt-0.5 text-ui text-ink-3">
                Berlaku otomatis untuk rincian kiloan di Kasir dan Antrean Pick-Up.
              </p>
            </div>

            <div className="rounded-surface border border-transparent bg-white p-5 shadow-ring sm:p-6">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <span className="text-[13px] font-semibold text-ink-2">Mode pembulatan</span>
                  <Segmented
                    value={draftRounding.price_rounding_mode}
                    onChange={(mode) => {
                      setDraftRounding((prev) => ({ ...prev, price_rounding_mode: mode }));
                      setRoundingError(null);
                    }}
                    options={ROUNDING_MODE_OPTIONS}
                    ariaLabel="Mode pembulatan harga"
                    layoutId="settings-rounding-mode"
                    className="w-fit max-w-full"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-[13px] font-semibold text-ink-2">Kelipatan pembulatan</span>
                  <Segmented
                    value={String(draftRounding.price_rounding_unit)}
                    onChange={(val) => {
                      const nextUnit = Number(val) as RoundingUnitOption;
                      setDraftRounding((prev) => ({ ...prev, price_rounding_unit: nextUnit }));
                      setRoundingError(null);
                    }}
                    options={ROUNDING_UNIT_OPTIONS}
                    ariaLabel="Unit pembulatan harga"
                    layoutId="settings-rounding-unit"
                    className="w-fit max-w-full"
                  />
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-4 border-t border-ink/[0.08] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-ui tabular-nums text-ink-2">
                  Contoh:{' '}
                  <span className="font-semibold text-ink">Rp24.500</span> →{' '}
                  <span className="font-bold text-brand-700">
                    {formatRupiah(roundPriceToRule(24500, roundingRulePreview))}
                  </span>
                  <span className="mx-2 text-ink-3">·</span>
                  <span className="font-semibold text-ink">Rp24.400</span> →{' '}
                  <span className="font-bold text-brand-700">
                    {formatRupiah(roundPriceToRule(24400, roundingRulePreview))}
                  </span>
                </p>

                <Button
                  disabled={!isRoundingDirty || isSavingRounding}
                  onClick={() => void handleSaveRounding()}
                >
                  {isSavingRounding ? (
                    <Loader2 aria-hidden="true" className="animate-spin" />
                  ) : (
                    <Check aria-hidden="true" />
                  )}
                  <span>{isSavingRounding ? 'Menyimpan…' : 'Simpan pembulatan'}</span>
                </Button>
              </div>

              {roundingError && (
                <p role="alert" className="mt-3 text-caption font-semibold text-danger">
                  {roundingError}
                </p>
              )}
            </div>
          </section>

          {/* Tarif Jenis Laundry */}
          <ServiceListCard
            title="Jenis laundry (kiloan)"
            subtitle="Atur harga per kilogram, perkiraan lama pengerjaan, dan ketersediaan paket di kasir."
            items={laundryTypes}
            togglingId={togglingId}
            onToggleActive={(item) => void handleToggleActive(item)}
            onEdit={openEditDrawer}
          />

          {/* Tarif Layanan Tambahan */}
          <ServiceListCard
            title="Layanan tambahan & setrika"
            subtitle="Varian Setrika Saja (per kg) dan biaya Treatment Noda (per nota)."
            items={additionalServices}
            togglingId={togglingId}
            onToggleActive={(item) => void handleToggleActive(item)}
            onEdit={openEditDrawer}
          />

          <p className="text-caption text-ink-3">
            Perubahan tarif hanya berlaku untuk pesanan baru. Nota yang sudah terbit tetap memakai harga saat
            pesanan dicatat.
          </p>
        </div>
      )}

      {/* Drawer Edit Tarif Layanan */}
      <Drawer
        open={Boolean(editingItem)}
        onClose={closeEditDrawer}
        title={editingItem ? `Ubah tarif · ${editingItem.name}` : 'Ubah tarif'}
        description={editingItem ? getDimensionLabel(editingItem.dimension) : undefined}
        footer={
          editingItem && (
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <Button variant="secondary" disabled={isSavingService} onClick={closeEditDrawer}>
                Batal
              </Button>
              <Button
                type="submit"
                form="edit-service-tariff-form"
                disabled={!isDrawerDirty || isSavingService}
              >
                {isSavingService ? (
                  <Loader2 aria-hidden="true" className="animate-spin" />
                ) : (
                  <Check aria-hidden="true" />
                )}
                <span>{isSavingService ? 'Menyimpan…' : 'Simpan perubahan'}</span>
              </Button>
            </div>
          )
        }
      >
        {editingItem && (
          <form
            id="edit-service-tariff-form"
            onSubmit={(event) => void handleSaveDrawer(event)}
            className="flex flex-col gap-5"
          >
            {drawerGeneralError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-inset bg-danger-soft px-3.5 py-3 text-ui text-danger"
              >
                <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>{drawerGeneralError}</span>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="service-name-input" className="text-[13px] font-semibold text-ink-2">
                Nama layanan
              </label>
              <Input
                id="service-name-input"
                data-autofocus
                value={draftName}
                onChange={(e) => {
                  setDraftName(e.target.value);
                  setDrawerErrors((prev) => ({ ...prev, name: undefined }));
                }}
                error={drawerErrors.name}
                helperText="Ditampilkan pada nota digital dan tabel tarif (3–100 karakter)."
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="service-price-input" className="text-[13px] font-semibold text-ink-2">
                Harga ({editingItem.pricing_unit === 'PER_KG' ? 'per kg' : 'per nota'})
              </label>
              <Input
                id="service-price-input"
                type="text"
                inputMode="numeric"
                disabled={isEditingPriceLocked}
                value={draftPriceText}
                onChange={(e) => {
                  setDraftPriceText(e.target.value.replace(/[^\d]/g, ''));
                  setDrawerErrors((prev) => ({ ...prev, price: undefined }));
                }}
                leadingIcon={<span className="text-ui font-semibold text-ink-3">Rp</span>}
                trailingAddon={editingItem.pricing_unit === 'PER_KG' ? '/kg' : '/nota'}
                className="tabular-nums"
                error={drawerErrors.price}
                helperText={
                  isEditingPriceLocked
                    ? 'Harga untuk layanan ini sudah ditetapkan Rp0 dan tidak dapat diubah.'
                    : editingItem.pricing_unit === 'PER_KG'
                    ? 'Isi nominal antara Rp500 hingga Rp500.000.'
                    : 'Isi nominal antara Rp0 hingga Rp1.000.000.'
                }
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="service-sla-input" className="text-[13px] font-semibold text-ink-2">
                Perkiraan lama pengerjaan (opsional)
              </label>
              <Input
                id="service-sla-input"
                type="text"
                inputMode="numeric"
                value={draftSlaText}
                placeholder="Kosongkan bila tidak ada batas waktu khusus"
                onChange={(e) => {
                  setDraftSlaText(e.target.value.replace(/[^\d]/g, ''));
                  setDrawerErrors((prev) => ({ ...prev, default_duration_hours: undefined }));
                }}
                trailingAddon="jam"
                className="tabular-nums"
                error={drawerErrors.default_duration_hours}
                helperText="Isi dalam satuan jam, antara 1 hingga 720 jam (contoh: 24 jam = 1 hari, 72 jam = 3 hari). Boleh dikosongkan."
              />
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold text-ink-2">Status layanan</span>
              {isEditingBaseLocked ? (
                <p className="rounded-inset bg-canvas px-3.5 py-2.5 text-ui text-ink-2">
                  Layanan ini merupakan layanan utama sehingga tidak dapat dinonaktifkan.
                </p>
              ) : (
                <>
                  <Segmented
                    value={draftActive ? 'ACTIVE' : 'INACTIVE'}
                    onChange={(val) => {
                      setDraftActive(val === 'ACTIVE');
                      setDrawerErrors((prev) => ({ ...prev, is_active: undefined }));
                    }}
                    options={SERVICE_STATUS_OPTIONS}
                    ariaLabel="Status layanan"
                    layoutId="drawer-service-active"
                    className="w-full"
                  />
                  {drawerErrors.is_active && (
                    <p role="alert" className="text-caption font-semibold text-danger">
                      {drawerErrors.is_active}
                    </p>
                  )}
                </>
              )}
            </div>
          </form>
        )}
      </Drawer>
    </AppShell>
  );
}

export default TariffSettingsPage;
