/**
 * Nomor HP pelanggan disimpan dalam format lokal kanonik 08xx agar pencarian dan
 * agregasi per pelanggan tidak pecah karena kasir mengetik 08xx / 62xx / +62xx.
 * Aturan di sini harus identik dengan backfill di migrasi
 * 20261209101655_order_lifecycle_sla_snapshot: prefiks +62 / 62 / 0062 diganti 0,
 * dan nol ganda di depan nomor nasional (mis. 62 0812...) dibuang.
 */
export const normalizePhoneLocal = (phone: string): string => {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return digits;
  const national = digits.startsWith('0062') ? digits.slice(4) : digits.startsWith('62') ? digits.slice(2) : digits;
  return `0${national.replace(/^0+/, '')}`;
};

/** wa.me hanya menerima digit berawalan kode negara tanpa "+" atau "0". */
export const toWaNumber = (phone: string): string | null => {
  const digits = phone.replace(/\D/g, '');
  // Nomor tanpa prefiks 0 / 62 / 0062 tidak bisa dipastikan nomor Indonesia.
  if (!/^(?:0062|62|0)/.test(digits)) return null;
  const local = normalizePhoneLocal(digits);
  return local.length >= 9 ? `62${local.slice(1)}` : null;
};

/** Untuk nota publik: 081200000001 -> 0812****0001, agar nomor tidak bocor saat tautan nota diteruskan. */
export const maskPhone = (phone: string): string => {
  const digits = phone.replace(/\D/g, '');
  const local = digits.startsWith('62') ? `0${digits.slice(2)}` : digits;
  if (local.length <= 8) {
    return `${local.slice(0, 2)}${'*'.repeat(Math.max(local.length - 4, 0))}${local.slice(-2)}`;
  }
  return `${local.slice(0, 4)}${'*'.repeat(local.length - 8)}${local.slice(-4)}`;
};
