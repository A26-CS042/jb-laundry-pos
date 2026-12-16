const ORDER_CASHIER_STORAGE_KEY = 'jb_laundry_order_cashiers_v1';
const MAX_CACHED_ENTRIES = 200;

function readStore(): Record<string, string> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(ORDER_CASHIER_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const result: Record<string, string> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === 'string' && val.trim()) {
        result[key] = val.trim();
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveOrderCashier(orderId: string, cashierName: string): void {
  const trimmedName = cashierName.trim();
  if (!orderId || !trimmedName) return;
  if (typeof window === 'undefined' || !window.localStorage) return;

  try {
    const store = readStore();
    delete store[orderId];
    store[orderId] = trimmedName;

    const entries = Object.entries(store);
    const bounded =
      entries.length > MAX_CACHED_ENTRIES
        ? Object.fromEntries(entries.slice(entries.length - MAX_CACHED_ENTRIES))
        : store;

    window.localStorage.setItem(ORDER_CASHIER_STORAGE_KEY, JSON.stringify(bounded));
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
}

export function getSavedOrderCashier(orderId: string): string | null {
  if (!orderId) return null;
  const store = readStore();
  return store[orderId] ?? null;
}
