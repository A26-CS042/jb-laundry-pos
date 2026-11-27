/**
 * Nomor disimpan sesuai input kasir (08xx / 62xx / +62xx, sudah lolos Joi).
 * wa.me hanya menerima digit berawalan kode negara tanpa "+" atau "0".
 */
export const toWaNumber = (phone: string): string | null => {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('62')) return digits.length >= 10 ? digits : null;
  if (digits.startsWith('0')) return digits.length >= 9 ? `62${digits.slice(1)}` : null;
  return null;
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
