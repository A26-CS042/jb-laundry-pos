import {
  AiIntentType,
  PickupAlertTag,
  PickupBagType,
  PickupChecklistEntry,
  PickupLocationType,
} from '../types/pos';
import { formatRupiah } from './format';
import { OUTLET_OWNER_NAME } from '../config/outlet';
import { SATUAN_CATALOG } from './pricing';

export const PICKUP_CLOTHING_ITEMS: Array<{ id: string; label: string }> = [
  { id: 'kemeja', label: 'Kemeja / Koko' },
  { id: 'kaos', label: 'Kaos' },
  { id: 'daster', label: 'Daster' },
  { id: 'celana-panjang', label: 'Celana Panjang' },
  { id: 'celana-pendek', label: 'Celana Pendek' },
  { id: 'handuk', label: 'Handuk' },
  { id: 'sarung', label: 'Sarung' },
  { id: 'hijab', label: 'Hijab' },
  { id: 'daleman', label: 'Daleman' },
  { id: 'kaos-kaki', label: 'Kaos Kaki' },
];

export const PICKUP_SATUAN_ITEMS = SATUAN_CATALOG.filter(
  (item) => item.id !== 'kemeja' && item.id !== 'celana'
);

export const PICKUP_BAG_OPTIONS: Array<{ value: PickupBagType; label: string }> = [
  { value: 'TOTEBAG_JB', label: 'Totebag JB Laundry' },
  { value: 'KANTONG_PLASTIK', label: 'Kantong Plastik' },
  { value: 'TAS_KAIN_SENDIRI', label: 'Tas Kain Sendiri' },
  { value: 'LAINNYA', label: 'Lainnya' },
];

export const PICKUP_LOCATION_OPTIONS: Array<{ value: PickupLocationType; label: string }> = [
  { value: 'POS_WISMA_SANI', label: 'Pos Wisma Sani' },
  { value: 'OUTLET', label: 'Antar ke Outlet' },
  { value: 'RUMAH', label: 'Alamat Rumah' },
];

const SHORT_LABEL_MAP: Record<string, string> = {
  'Celana Panjang': 'C. Panjang',
  'Celana Pendek': 'C. Pendek',
};

export function formatChecklistSummary(checklist: PickupChecklistEntry[]): string {
  return checklist
    .filter((entry) => entry.quantity > 0)
    .map((entry) => `${SHORT_LABEL_MAP[entry.label] ?? entry.label} ${entry.quantity}`)
    .join(' · ');
}

/**
 * Aturan lokal (AI offline) untuk membaca catatan pelanggan pada form pick-up.
 * Mendeteksi item satuan (sprei, bed cover, selimut, dll.) & perhatian khusus kasir.
 */
export function parsePickupNoteLocally(
  note: string,
  locationType?: PickupLocationType
): {
  detectedSatuan: Array<{ itemId: string; name: string; price: number; quantity: number }>;
  aiTags: PickupAlertTag[];
} {
  const lower = note.toLowerCase();
  const detectedSatuan: Array<{ itemId: string; name: string; price: number; quantity: number }> = [];
  const aiTags: PickupAlertTag[] = [];

  const keywordCatalog: Array<{ pattern: RegExp; catalogId: string }> = [
    { pattern: /(\d+)?\s*(?:buah\s+|pcs\s+)?(bed\s*cover|bedcover)/i, catalogId: 'bed-cover' },
    { pattern: /(\d+)?\s*(?:buah\s+|pcs\s+)?(sprei)/i, catalogId: 'sprei' },
    { pattern: /(\d+)?\s*(?:buah\s+|pcs\s+)?(selimut)/i, catalogId: 'selimut' },
    { pattern: /(\d+)?\s*(?:buah\s+|pcs\s+)?(gorden)/i, catalogId: 'gorden' },
    { pattern: /(\d+)?\s*(?:buah\s+|pcs\s+)?(jas)/i, catalogId: 'jas' },
    { pattern: /(\d+)?\s*(?:buah\s+|pcs\s+)?(sepatu)/i, catalogId: 'sepatu' },
  ];

  for (const matcher of keywordCatalog) {
    const match = lower.match(matcher.pattern);
    if (match) {
      const catalogItem = SATUAN_CATALOG.find((item) => item.id === matcher.catalogId);
      if (catalogItem) {
        const qty = match[1] ? Math.max(1, parseInt(match[1], 10)) : 1;
        detectedSatuan.push({
          itemId: catalogItem.id,
          name: catalogItem.name,
          price: catalogItem.price,
          quantity: qty,
        });
        aiTags.push({
          label: `${qty} ${catalogItem.name}`,
          variant: 'info',
          kind: 'satuan',
        });
      }
    }
  }

  if (
    locationType === 'POS_WISMA_SANI' &&
    !aiTags.some((t) => t.kind === 'satuan') &&
    /pos|titip|satpam|darmin/i.test(lower)
  ) {
    aiTags.push({ label: 'Taruh di Pos', variant: 'info', kind: 'location' });
  }

  if (/pisah|putih/i.test(lower)) {
    aiTags.push({ label: 'Pisah Baju Putih', variant: 'warning', kind: 'warning' });
  }

  if (/noda|kopi|tinta|kotor/i.test(lower)) {
    aiTags.push({ label: 'Ada Noda', variant: 'warning', kind: 'warning' });
  }

  if (/cepat|kilat|express|buruan|dipakai/i.test(lower)) {
    aiTags.push({ label: 'Minta Cepat', variant: 'danger', kind: 'urgent' });
  }

  return { detectedSatuan, aiTags };
}

/**
 * Menyusun draf balasan otomatis bebas emoji (CS042-56) sesuai klasifikasi 4-Intent Router.
 */
export function buildIntentAutoReply(
  intent: AiIntentType,
  customerName: string,
  pickupUrl: string,
  weightKg = 0,
  estimatedTotal = 0
): string {
  const name = customerName.trim() || 'Kak';

  if (intent === 'PEMESANAN') {
    const estLine =
      estimatedTotal > 0
        ? `\nPerkiraan sementara (${weightKg > 0 ? `${weightKg} kg` : 'sesuai checklist'}): ${formatRupiah(
            estimatedTotal
          )} (final setelah ditimbang di outlet).`
        : '';
    return (
      `Siap, Kak ${name}. Supaya kasir bisa langsung jemput & timbang cucian dengan rapi, ` +
      `silakan isi Form Pick-Up & Checklist Cucian di tautan berikut:\n${pickupUrl}${estLine}\n\n` +
      `Jika sudah ditaruh di pos atau ingin dijemput kurir, beri tahu kami ya Kak.`
    );
  }

  if (intent === 'TANYA_TARIF') {
    return (
      `Halo Kak ${name}, berikut tarif resmi JB Laundry:\n` +
      `- Cuci + Setrika Lengkap: Reguler Rp7.000/kg (3 hari), Express Rp10.000/kg (24 jam), Kilat Rp12.000/kg (12 jam)\n` +
      `- Cuci Saja: Reguler Rp5.000/kg (2 hari), Express Rp10.000/kg, Kilat Rp12.000/kg\n` +
      `- Setrika Saja: Reguler Rp6.000/kg, Express Rp8.000/kg, Kilat Rp10.000/kg\n` +
      `- Satuan: Sprei mulai Rp15.000 (s.d. 4 sarung bantal) / Rp20.000 (s.d. 8 sarung bantal atau rample); Bed Cover & Selimut sesuai ukuran K/B/J (dikonfirmasi kasir)\n` +
      `- Dry Clean tersedia dengan tambahan +Rp14.000 dari tarif satuan.\n\n` +
      `Harga final dihitung setelah ditimbang di outlet. Jika ingin antar-jemput, silakan isi form: ${pickupUrl}`
    );
  }

  if (intent === 'TANYA_STATUS') {
    return (
      `Halo Kak ${name}, kami sedang mengecek status cucian Kakak di sistem kasir. ` +
      `Mohon tunggu sebentar ya Kak, atau silakan cek tautan nota digital yang sudah dikirimkan sebelumnya.`
    );
  }

  if (intent === 'KELUHAN') {
    return (
      `Mohon maaf atas ketidaknyamanannya, Kak ${name}. Laporan Kakak sudah kami teruskan ke pemilik outlet (${OUTLET_OWNER_NAME}) untuk pengecekan dan penanganan prioritas. Kami akan segera menghubungi Kakak kembali.`
    );
  }

  return (
    `Halo Kak ${name}, terima kasih telah menghubungi JB Laundry. Maaf, layanan kami hanya melayani jasa cuci, setrika, satuan, dan antar-jemput laundry. Jika membutuhkan layanan laundry, silakan hubungi kami kapan saja.`
  );
}
