export const OUTLET_NAME: string = import.meta.env.VITE_OUTLET_NAME || 'JB Laundry';
export const OUTLET_ADDRESS: string =
  import.meta.env.VITE_OUTLET_ADDRESS ||
  'Kavling Agraria No. 62 RT 002 RW 016, Duren Sawit, Jakarta Timur 13440';
export const OUTLET_HOURS: string =
  import.meta.env.VITE_OUTLET_HOURS || 'Buka 07.00–21.00';
export const OUTLET_WA_PHONE: string =
  import.meta.env.VITE_OUTLET_WA_PHONE || '085810379773';
export const OUTLET_WA_PHONE_SECONDARY: string =
  import.meta.env.VITE_OUTLET_WA_PHONE_SECONDARY || '081220100290';
export const OUTLET_WA_DISPLAY: string =
  import.meta.env.VITE_OUTLET_WA_DISPLAY || '085810379773 / 081220100290';
export const OUTLET_OWNER_NAME: string =
  import.meta.env.VITE_OUTLET_OWNER_NAME || 'Pak Mujahidin';

/**
 * Menghasilkan URL publik Form Pick-Up agar tetap valid di localhost, Vercel, maupun domain custom.
 */
export function getPublicPickupUrl(): string {
  const envBase = import.meta.env.VITE_PUBLIC_APP_URL?.trim();
  if (envBase) {
    return `${envBase.replace(/\/+$/, '')}/pickup`;
  }
  const basePath = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${basePath}/pickup`;
  }
  return '/pickup';
}
