import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, CheckCircle2, Home, MapPin, MessageCircle, NotebookPen, Phone, Store, User } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Segmented } from '../components/ui/segmented';
import { Stepper } from '../components/ui/stepper';
import { RevealGroup, RevealItem } from '../components/ui/reveal';
import { Wordmark } from '../components/brand/Wordmark';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import {
  ChatPrefillData,
  PickupBagType,
  PickupLocationType,
  PickupQueueItem,
  SatuanSizeCode,
  SpreiType,
} from '../types/pos';
import {
  normalizePhone,
  toWhatsAppLink,
  validateIndonesianPhone08,
} from '../utils/format';
import {
  parsePickupNoteLocally,
  formatChecklistSummary,
  PICKUP_BAG_OPTIONS,
  PICKUP_CLOTHING_ITEMS,
  PICKUP_LOCATION_OPTIONS,
  PICKUP_SATUAN_ITEMS,
} from '../utils/pickupAi';
import {
  formatSatuanItemDisplayName,
  parseFlexiblePillowcaseCount,
  SATUAN_SIZE_OPTIONS,
  SPREI_TYPE_OPTIONS,
} from '../utils/pricing';
import { ApiErrorShape } from '../lib/axios';
import { OUTLET_WA_PHONE } from '../config/outlet';

interface PublicPickupLocationState {
  prefill?: ChatPrefillData;
}

type FieldErrors = Partial<Record<'name' | 'phone' | 'address', string>>;

interface PickupSatuanInputState {
  quantity: number;
  size?: SatuanSizeCode | '';
  spreiType?: SpreiType;
  pillowcaseCountText?: string;
}

const LOCATION_ICONS: Record<PickupLocationType, typeof MapPin> = {
  POS_WISMA_SANI: MapPin,
  OUTLET: Store,
  RUMAH: Home,
};

function TotalPieces({ value, className }: { value: number; className?: string }): JSX.Element {
  return (
    <span className={cn('relative inline-flex overflow-hidden tabular-nums', className)} aria-live="polite">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.15, ease: 'easeOut' } }}
          exit={{ opacity: 0, y: -4, transition: { duration: 0.1, ease: 'easeOut' } }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
      <span className="ml-1">potong</span>
    </span>
  );
}

function SectionHeading({ id, title, hint }: { id: string; title: string; hint?: string }): JSX.Element {
  return (
    <div className="mb-4">
      <h2 id={id} className="text-section font-bold text-ink">
        {title}
      </h2>
      {hint && <p className="mt-0.5 text-ui text-ink-3">{hint}</p>}
    </div>
  );
}

export function PublicPickupPage(): JSX.Element {
  const location = useLocation();
  const chatPrefill = ((location.state as PublicPickupLocationState | null) ?? null)?.prefill;
  const { addPickupQueueItem, pushToast } = useApp();

  const [customerName, setCustomerName] = useState<string>(chatPrefill?.customerName ?? '');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [locationType, setLocationType] = useState<PickupLocationType>(chatPrefill?.locationType ?? 'POS_WISMA_SANI');
  const [customAddress, setCustomAddress] = useState<string>(
    chatPrefill?.locationType === 'RUMAH' ? (chatPrefill.pickupAddress ?? '') : ''
  );
  const [bagType, setBagType] = useState<PickupBagType>('TOTEBAG_JB');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [satuanEntries, setSatuanEntries] = useState<Record<string, PickupSatuanInputState>>({});
  const [satuanErrors, setSatuanErrors] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string>(chatPrefill?.note ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submittedItem, setSubmittedItem] = useState<PickupQueueItem | null>(null);

  const updateSatuanEntry = (itemId: string, patch: Partial<PickupSatuanInputState>): void => {
    setSatuanErrors((prev) => {
      if (!prev[itemId]) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    setSatuanEntries((prev) => {
      const current = prev[itemId] ?? { quantity: 0 };
      const nextQuantity =
        patch.quantity !== undefined ? Math.max(0, patch.quantity) : current.quantity;
      return {
        ...prev,
        [itemId]: {
          ...current,
          ...patch,
          quantity: nextQuantity,
        },
      };
    });
  };

  const selectedSatuanItems = useMemo(() => {
    return PICKUP_SATUAN_ITEMS.filter((item) => (satuanEntries[item.id]?.quantity ?? 0) > 0).map(
      (item) => {
        const entry = satuanEntries[item.id];
        const quantity = entry?.quantity ?? 0;
        const spreiType = item.kind === 'sprei' ? (entry?.spreiType ?? 'BIASA') : undefined;
        const pillowcaseCount =
          item.kind === 'sprei' ? parseFlexiblePillowcaseCount(entry?.pillowcaseCountText) : undefined;
        const size = item.kind === 'sized' && entry?.size ? entry.size : undefined;
        const displayName = formatSatuanItemDisplayName({
          baseName: item.name,
          kind: item.kind,
          spreiType,
          pillowcaseCount,
          size,
        });
        return {
          id: item.id,
          kind: item.kind,
          baseName: item.name,
          displayName,
          quantity,
          size,
          spreiType,
          pillowcaseCount,
        };
      }
    );
  }, [satuanEntries]);

  const totalSatuanCount = useMemo(
    () => selectedSatuanItems.reduce((sum, item) => sum + item.quantity, 0),
    [selectedSatuanItems]
  );

  const totalPieces = useMemo(
    () =>
      PICKUP_CLOTHING_ITEMS.reduce((sum, item) => sum + (quantities[item.id] ?? 0), 0) +
      totalSatuanCount,
    [quantities, totalSatuanCount]
  );
  const activeBagLabel = PICKUP_BAG_OPTIONS.find((b) => b.value === bagType)?.label ?? 'Totebag JB Laundry';
  const displayLocation =
    locationType === 'RUMAH'
      ? customAddress.trim() || 'Alamat rumah'
      : PICKUP_LOCATION_OPTIONS.find((l) => l.value === locationType)?.label ?? 'Pos Wisma Sani';

  const validate = (): FieldErrors => {
    const next: FieldErrors = {};
    if (customerName.trim().length < 2) next.name = 'Isi nama minimal 2 huruf.';
    const phoneErr = validateIndonesianPhone08(customerPhone, 'final');
    if (phoneErr) next.phone = phoneErr;
    if (locationType === 'RUMAH' && customAddress.trim().length < 5) next.address = 'Tulis alamat atau patokan rumah.';
    return next;
  };

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) return;

    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) {
      const firstField = found.name ? 'pickup-name' : found.phone ? 'pickup-phone' : 'pickup-address';
      const el = document.getElementById(firstField);
      if (firstField === 'pickup-phone') {
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (el instanceof HTMLInputElement) {
          el.focus({ preventScroll: true });
        }
        if (found.phone) {
          pushToast('error', 'Nomor WhatsApp tidak valid', found.phone);
        }
      } else {
        el?.focus();
      }
      return;
    }

    const nextSatuanErrors: Record<string, string> = {};
    for (const s of selectedSatuanItems) {
      if (s.kind === 'sized' && !s.size) {
        nextSatuanErrors[s.id] = 'Pilih ukuran (K/B/J) terlebih dahulu.';
      }
    }
    setSatuanErrors(nextSatuanErrors);
    if (Object.keys(nextSatuanErrors).length > 0) {
      const firstErrorId = Object.keys(nextSatuanErrors)[0];
      document
        .getElementById(`pickup-satuan-${firstErrorId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      pushToast('error', 'Ukuran item belum dipilih', 'Pilih ukuran (K/B/J) untuk item yang dipilih.');
      return;
    }

    const { detectedSatuan: noteDetectedSatuan, aiTags: noteAiTags } = parsePickupNoteLocally(
      note,
      locationType
    );
    const formDetectedSatuan = selectedSatuanItems.map((s) => ({
      itemId: s.id,
      name: s.displayName,
      price: 0,
      quantity: s.quantity,
    }));
    const formIds = new Set(formDetectedSatuan.map((s) => s.itemId));
    const mergedDetectedSatuan = [
      ...formDetectedSatuan,
      ...noteDetectedSatuan.filter((n) => !formIds.has(n.itemId)),
    ];

    const formSatuanTags = selectedSatuanItems.map((s) => ({
      label: `${s.quantity} ${s.displayName}`,
      variant: 'info' as const,
      kind: 'satuan' as const,
    }));
    const formBaseLower = selectedSatuanItems.map((s) => s.baseName.toLowerCase());
    const mergedAiTags = [
      ...formSatuanTags,
      ...noteAiTags.filter((tag) => {
        if (tag.kind !== 'satuan') return true;
        const lowerTag = tag.label.toLowerCase();
        return !formBaseLower.some((base) => lowerTag.includes(base));
      }),
    ].slice(0, 20);

    const checklist = [
      ...PICKUP_CLOTHING_ITEMS.map((item) => ({
        id: item.id,
        label: item.label,
        quantity: quantities[item.id] ?? 0,
      })).filter((item) => item.quantity > 0),
      ...selectedSatuanItems.map((s) => ({
        id: s.id,
        label: s.displayName,
        quantity: s.quantity,
      })),
    ];

    setIsSubmitting(true);
    try {
      const createdItem = await addPickupQueueItem({
        customer_name: customerName.trim(),
        customer_phone: normalizePhone(customerPhone),
        location_type: locationType,
        pickup_location: locationType === 'RUMAH' ? customAddress.trim() : displayLocation,
        bag_type: bagType,
        bag_label: activeBagLabel,
        checklist,
        total_pieces: totalPieces,
        detected_satuan: mergedDetectedSatuan,
        note: note.trim(),
        ai_tags: mergedAiTags,
        source: 'PUBLIC_FORM',
      });

      setSubmittedItem(createdItem);
      window.scrollTo({ top: 0 });
      pushToast('success', `Permintaan #${createdItem.orderCode} terkirim`, 'Masuk ke antrean pick-up kasir.');
    } catch (err) {
      const apiErr = err as ApiErrorShape;
      pushToast(
        'error',
        'Gagal mengirim permintaan pick-up',
        apiErr?.message || 'Periksa koneksi internet Anda lalu coba kirim ulang.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = (): void => {
    setSubmittedItem(null);
    setQuantities({});
    setSatuanEntries({});
    setSatuanErrors({});
    setNote('');
    setErrors({});
  };

  const topBar = (
    <header className="mx-auto flex max-w-page items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-0 lg:py-[23px]">
      <Link to="/" className="rounded-inset" aria-label="JB Laundry, beranda">
        <Wordmark className="h-[30px] sm:h-[35px]" />
      </Link>
    </header>
  );

  if (submittedItem) {
    const checklistText = formatChecklistSummary(submittedItem.checklist);
    const confirmLink = toWhatsAppLink(
      OUTLET_WA_PHONE,
      `Halo JB Laundry, saya konfirmasi permintaan pick-up #${submittedItem.orderCode} atas nama ${submittedItem.customerName} (${submittedItem.totalPieces} potong) di ${submittedItem.pickupLocation}.`
    );
    return (
      <div className="min-h-dvh bg-canvas">
        {topBar}
        <main className="mx-auto max-w-[480px] px-4 pb-16 pt-4 sm:pt-10">
          <RevealGroup>
            <RevealItem>
              <div className="rounded-surface border border-transparent bg-white p-6 shadow-ring sm:p-8">
                <CheckCircle2 aria-hidden="true" className="size-8 text-success" />
                <h1 className="mt-4 text-page font-bold text-ink">Permintaan pick-up terkirim</h1>
                <p className="mt-2 text-body text-ink-2">
                  Cucian atas nama <span className="font-semibold text-ink">{submittedItem.customerName}</span> sudah
                  masuk ke antrean kasir.
                </p>

                <div className="mt-6 rounded-inset bg-canvas px-4 py-3">
                  <p className="text-caption font-semibold text-ink-3">Nomor antrean sementara</p>
                  <p className="mt-0.5 text-[22px] font-extrabold tabular-nums tracking-[-0.01em] text-ink">
                    #{submittedItem.orderCode}
                  </p>
                </div>

                <dl className="mt-5 divide-y divide-ink/[0.08] text-ui">
                  {[
                    ['Titik jemput', submittedItem.pickupLocation],
                    ['Wadah', submittedItem.bagLabel],
                    ['Jumlah', `${submittedItem.totalPieces} potong`],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4 py-2.5">
                      <dt className="text-ink-3">{label}</dt>
                      <dd className="text-right font-semibold text-ink">{value}</dd>
                    </div>
                  ))}
                </dl>
                {checklistText && <p className="mt-1 text-ui text-ink-2">{checklistText}</p>}
              </div>
            </RevealItem>

            <RevealItem>
              <p className="mt-6 px-1 text-ui text-ink-2">
                Supaya kurir tidak berangkat sia-sia, kirim konfirmasi ke WhatsApp outlet. Harga final dan nota digital
                dikirim ke {submittedItem.customerPhone} setelah cucian ditimbang.
              </p>
              <div className="mt-5 flex flex-col gap-3">
                <a
                  href={confirmLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-[52px] items-center justify-center gap-2 rounded-full bg-success px-6 text-base font-semibold text-white transition-[transform,background-color] duration-150 ease-out hover:bg-[#055C38] active:scale-[0.98] [&_svg]:size-5"
                >
                  <MessageCircle aria-hidden="true" />
                  Konfirmasi lewat WhatsApp
                </a>
                <Button variant="secondary" onClick={resetForm} className="w-full">
                  Buat permintaan baru
                </Button>
                <Link
                  to="/"
                  className="py-2 text-center text-ui font-semibold text-brand-700 underline-offset-4 hover:underline"
                >
                  Kembali ke beranda
                </Link>
              </div>
            </RevealItem>
          </RevealGroup>
        </main>
      </div>
    );
  }

  const summaryRows: Array<[string, string]> = [
    ['Pelanggan', customerName.trim() || 'Belum diisi'],
    ['WhatsApp', customerPhone.trim() || 'Belum diisi'],
    ['Titik jemput', displayLocation],
    ['Wadah', activeBagLabel],
    ['Catatan', note.trim() ? 'Ada catatan' : 'Tidak ada'],
  ];

  return (
    <div className="min-h-dvh bg-canvas">
      {topBar}

      <main className="mx-auto max-w-page px-4 pb-36 pt-2 sm:px-6 lg:px-0 lg:pb-24 lg:pt-6">
        <div className="max-w-[640px]">
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.015em] text-ink sm:text-title sm:font-bold">
            Form pick-up laundry
          </h1>
          <p className="mt-2 text-body text-ink-2">
            Untuk titip dari pos atau rumah. Tanpa login, cukup nama dan nomor WhatsApp.
          </p>
        </div>

        {chatPrefill && chatPrefill.tags.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center gap-2 text-ui text-ink-2">
            <MessageCircle aria-hidden="true" className="size-4 text-brand-600" />
            <span className="font-semibold">Terisi dari Asisten Chat:</span>
            {chatPrefill.tags.map((tag, i) => (
              <span key={`${tag}-${i}`} className="rounded-full bg-white px-2.5 py-1 text-caption font-semibold shadow-ring">
                {tag}
              </span>
            ))}
          </div>
        )}

        <div className="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
          <form id="public-pickup-form" onSubmit={handleSubmit} noValidate className="flex min-w-0 flex-col gap-10">
            <section aria-labelledby="pickup-data">
              <SectionHeading id="pickup-data" title="Data pelanggan" hint="Nomor WhatsApp dipakai kasir untuk konfirmasi dan nota." />
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="pickup-name" className="text-[13px] font-semibold text-ink-2">
                    Nama
                  </label>
                  <Input
                    id="pickup-name"
                    value={customerName}
                    autoComplete="name"
                    onChange={(event) => {
                      setCustomerName(event.target.value);
                      if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
                    }}
                    placeholder="Nama Anda"
                    leadingIcon={<User />}
                    error={errors.name}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="pickup-phone" className="text-[13px] font-semibold text-ink-2">
                    Nomor WhatsApp
                  </label>
                  <Input
                    id="pickup-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={customerPhone}
                    onChange={(event) => {
                      const val = event.target.value;
                      setCustomerPhone(val);
                      setErrors((prev) => ({
                        ...prev,
                        phone: validateIndonesianPhone08(val, 'live'),
                      }));
                    }}
                    onBlur={() => {
                      if (!customerPhone.trim()) return;
                      setErrors((prev) => ({
                        ...prev,
                        phone: validateIndonesianPhone08(customerPhone, 'final'),
                      }));
                    }}
                    placeholder="08xx-xxxx-xxxx"
                    leadingIcon={<Phone />}
                    helperText="Wajib diawali 08 (contoh: 0812-3456-7890)."
                    error={errors.phone}
                  />
                </div>
              </div>
            </section>

            <section aria-labelledby="pickup-location-title">
              <SectionHeading id="pickup-location-title" title="Titik jemput" />
              <div role="radiogroup" aria-labelledby="pickup-location-title" className="grid gap-3 sm:grid-cols-3">
                {PICKUP_LOCATION_OPTIONS.map((option) => {
                  const Icon = LOCATION_ICONS[option.value];
                  const selected = locationType === option.value;
                  return (
                    <label
                      key={option.value}
                      className={cn(
                        'flex h-14 cursor-pointer items-center gap-3 rounded-inset border bg-white px-4 text-ui font-semibold transition-[border-color,box-shadow,color] duration-150 ease-out',
                        'has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600',
                        selected
                          ? 'border-brand-600 text-ink shadow-[0_0_0_1px_theme(colors.brand.600)]'
                          : 'border-field text-ink-2 hover:border-ink-3'
                      )}
                    >
                      <input
                        type="radio"
                        name="pickup-location"
                        value={option.value}
                        checked={selected}
                        onChange={() => {
                          setLocationType(option.value);
                          if (errors.address) setErrors((prev) => ({ ...prev, address: undefined }));
                        }}
                        className="sr-only"
                      />
                      <Icon aria-hidden="true" className={cn('size-[18px] shrink-0', selected ? 'text-brand-600' : 'text-ink-3')} />
                      <span className="min-w-0 flex-1 truncate">{option.label}</span>
                      {selected && <Check aria-hidden="true" className="size-4 shrink-0 text-brand-600" />}
                    </label>
                  );
                })}
              </div>
              {locationType === 'RUMAH' && (
                <div className="mt-4 flex flex-col gap-1.5">
                  <label htmlFor="pickup-address" className="text-[13px] font-semibold text-ink-2">
                    Alamat atau patokan rumah
                  </label>
                  <Input
                    id="pickup-address"
                    value={customAddress}
                    autoComplete="street-address"
                    onChange={(event) => {
                      setCustomAddress(event.target.value);
                      if (errors.address) setErrors((prev) => ({ ...prev, address: undefined }));
                    }}
                    placeholder="Nama jalan, nomor, patokan"
                    error={errors.address}
                  />
                </div>
              )}
            </section>

            <section aria-labelledby="pickup-bag-title">
              <SectionHeading id="pickup-bag-title" title="Wadah cucian" hint="Wadah yang Anda serahkan ke kurir." />
              <div role="radiogroup" aria-labelledby="pickup-bag-title" className="grid grid-cols-2 gap-3">
                {PICKUP_BAG_OPTIONS.map((option) => {
                  const selected = bagType === option.value;
                  return (
                    <label
                      key={option.value}
                      className={cn(
                        'flex min-h-[52px] cursor-pointer items-center gap-3 rounded-inset border bg-white px-4 py-3 text-ui transition-[border-color,box-shadow] duration-150 ease-out',
                        'has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600',
                        selected
                          ? 'border-brand-600 font-semibold text-ink shadow-[0_0_0_1px_theme(colors.brand.600)]'
                          : 'border-field font-medium text-ink-2 hover:border-ink-3'
                      )}
                    >
                      <input
                        type="radio"
                        name="pickup-bag"
                        value={option.value}
                        checked={selected}
                        onChange={() => setBagType(option.value)}
                        className="sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className={cn(
                          'size-[18px] shrink-0 rounded-full border-2 bg-white transition-[border-width,border-color] duration-150 ease-out',
                          selected ? 'border-[5px] border-brand-600' : 'border-field'
                        )}
                      />
                      {option.label}
                    </label>
                  );
                })}
              </div>
            </section>

            <section aria-labelledby="pickup-items-title">
              <div className="mb-4 flex items-end justify-between gap-4">
                <div>
                  <h2 id="pickup-items-title" className="text-section font-bold text-ink">
                    Isi pakaian
                  </h2>
                  <p className="mt-0.5 text-ui text-ink-3">Hitung per potong. Boleh dikosongkan bila belum sempat.</p>
                </div>
                <TotalPieces value={totalPieces} className="shrink-0 text-ui font-bold text-ink" />
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
                {PICKUP_CLOTHING_ITEMS.map((item) => {
                  const qty = quantities[item.id] ?? 0;
                  return (
                    <div key={item.id} className="flex min-w-0 flex-col gap-1.5">
                      <span className={cn('truncate text-[13px] font-semibold', qty > 0 ? 'text-ink' : 'text-ink-2')}>
                        {item.label}
                      </span>
                      <Stepper
                        value={qty}
                        itemLabel={item.label}
                        className="w-full"
                        onChange={(next) => setQuantities((prev) => ({ ...prev, [item.id]: Math.max(0, next) }))}
                      />
                    </div>
                  );
                })}

                {PICKUP_SATUAN_ITEMS.filter(
                  (item) => item.kind !== 'sprei' && item.kind !== 'sized'
                ).map((item) => {
                  const qty = satuanEntries[item.id]?.quantity ?? 0;
                  return (
                    <div key={item.id} id={`pickup-satuan-${item.id}`} className="flex min-w-0 flex-col gap-1.5">
                      <span className={cn('truncate text-[13px] font-semibold', qty > 0 ? 'text-ink' : 'text-ink-2')}>
                        {item.name}
                      </span>
                      <Stepper
                        value={qty}
                        itemLabel={item.name}
                        className="w-full"
                        onChange={(next) => updateSatuanEntry(item.id, { quantity: next })}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
                {PICKUP_SATUAN_ITEMS.filter(
                  (item) => item.kind === 'sprei' || item.kind === 'sized'
                ).map((item) => {
                  const entry = satuanEntries[item.id];
                  const qty = entry?.quantity ?? 0;
                  const itemError = satuanErrors[item.id];
                  return (
                    <div
                      key={item.id}
                      id={`pickup-satuan-${item.id}`}
                      className={cn(
                        'flex flex-col gap-2.5 rounded-inset border bg-white px-4 py-3.5 transition-colors',
                        itemError
                          ? 'border-danger'
                          : qty > 0
                          ? 'border-brand-600 ring-1 ring-brand-600/15'
                          : 'border-ink/10'
                      )}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="truncate text-[14px] font-semibold text-ink">
                          {item.name}
                        </span>
                        <Stepper
                          value={qty}
                          itemLabel={item.name}
                          onChange={(next) =>
                            updateSatuanEntry(item.id, {
                              quantity: next,
                              ...(item.kind === 'sprei' && next > 0
                                ? { spreiType: entry?.spreiType ?? 'BIASA' }
                                : {}),
                            })
                          }
                        />
                      </div>

                      {item.kind === 'sprei' && (
                        <>
                          <div className="flex flex-col gap-1">
                            <span className="text-[13px] font-semibold text-ink-2">
                              Jenis sprei
                            </span>
                            <Segmented<SpreiType>
                              value={entry?.spreiType ?? 'BIASA'}
                              onChange={(val) =>
                                updateSatuanEntry(item.id, {
                                  spreiType: val,
                                  ...(qty === 0 ? { quantity: 1 } : {}),
                                })
                              }
                              options={SPREI_TYPE_OPTIONS}
                              ariaLabel={`Jenis sprei ${item.name}`}
                              size="sm"
                              className="w-full bg-canvas"
                            />
                          </div>

                          <div className="flex flex-col gap-1">
                            <label
                              htmlFor="pickup-sprei-pillow"
                              className="text-[13px] font-semibold text-ink-2"
                            >
                              Jumlah Sarung Bantal
                            </label>
                            <Input
                              id="pickup-sprei-pillow"
                              type="text"
                              inputMode="numeric"
                              value={entry?.pillowcaseCountText ?? ''}
                              onChange={(event) => {
                                const digits = event.target.value.replace(/\D/g, '');
                                updateSatuanEntry(item.id, {
                                  pillowcaseCountText: digits,
                                  ...(digits.length > 0 && qty === 0
                                    ? {
                                        quantity: 1,
                                        spreiType: entry?.spreiType ?? 'BIASA',
                                      }
                                    : {}),
                                });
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
                            onChange={(val) =>
                              updateSatuanEntry(item.id, {
                                size: val,
                                ...(qty === 0 ? { quantity: 1 } : {}),
                              })
                            }
                            options={SATUAN_SIZE_OPTIONS}
                            ariaLabel={`Ukuran ${item.name}`}
                            size="sm"
                            className="w-full bg-canvas"
                          />
                          {itemError && (
                            <p className="text-caption font-semibold text-danger" role="alert">
                              {itemError}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section aria-labelledby="pickup-note-title">
              <SectionHeading id="pickup-note-title" title="Catatan khusus" hint="Permintaan khusus untuk pencucian." />
              <label htmlFor="pickup-note" className="sr-only">
                Catatan untuk kasir
              </label>
              <textarea
                id="pickup-note"
                rows={3}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Contoh: baju putih dipisah, ada noda kopi di kerah."
                className="min-h-[96px] w-full rounded-inset border border-field bg-white px-4 py-3 text-base leading-6 text-ink transition-[border-color,box-shadow] duration-150 ease-out placeholder:text-ink-3 focus-visible:border-brand-600 focus-visible:shadow-[0_0_0_3px_rgba(35,100,180,0.18)] focus-visible:outline-none sm:text-[15px]"
              />
              <p className="mt-2 flex items-center gap-2 text-caption text-ink-3">
                <NotebookPen aria-hidden="true" className="size-3.5" />
                Kasir membaca catatan ini sebelum menimbang.
              </p>
            </section>
          </form>

          <aside className="hidden lg:sticky lg:top-6 lg:block" aria-label="Ringkasan pick-up">
            <div className="rounded-surface border border-transparent bg-white p-6 shadow-ring">
              <h2 className="text-section font-bold text-ink">Ringkasan</h2>
              <dl className="mt-4 flex flex-col gap-3 text-ui">
                {summaryRows.map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4">
                    <dt className="text-ink-3">{label}</dt>
                    <dd
                      className={cn(
                        'min-w-0 truncate text-right font-semibold',
                        value === 'Belum diisi' ? 'text-ink-3' : 'text-ink'
                      )}
                    >
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="mt-5 flex items-baseline justify-between gap-4 border-t border-ink/[0.08] pt-4">
                <span className="text-ui text-ink-3">Total</span>
                <TotalPieces value={totalPieces} className="text-[24px] font-extrabold text-ink" />
              </div>
              <Button type="submit" form="public-pickup-form" size="lg" disabled={isSubmitting} className="mt-5 w-full">
                {isSubmitting ? 'Mengirim permintaan...' : 'Kirim permintaan pick-up'}
              </Button>
              <p className="mt-3 text-caption leading-relaxed text-ink-3">
                Harga final dihitung setelah cucian ditimbang di outlet.
              </p>
            </div>
          </aside>
        </div>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-ink/[0.07] bg-white px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">
        <div className="mx-auto flex max-w-[640px] items-center gap-4">
          <div className="shrink-0">
            <p className="text-caption text-ink-3">Total</p>
            <TotalPieces value={totalPieces} className="text-base font-extrabold text-ink" />
          </div>
          <Button type="submit" form="public-pickup-form" size="lg" disabled={isSubmitting} className="flex-1">
            {isSubmitting ? 'Mengirim...' : 'Kirim permintaan'}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default PublicPickupPage;
