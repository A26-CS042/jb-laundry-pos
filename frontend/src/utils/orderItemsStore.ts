import { SelectedSatuanItem } from '../types/pos';
import { deserializeReceiptSatuanItems, serializeSelectedSatuanItems } from './pricing';

const ORDER_ITEMS_STORAGE_KEY = 'jb_laundry_order_items_v1';
const MAX_CACHED_ENTRIES = 200;

interface StoredOrderItemsEntry {
  satuan_items: ReturnType<typeof serializeSelectedSatuanItems>;
  dry_clean_items: ReturnType<typeof serializeSelectedSatuanItems>;
}

function readStore(): Record<string, StoredOrderItemsEntry> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(ORDER_ITEMS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const result: Record<string, StoredOrderItemsEntry> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const obj = val as Record<string, unknown>;
      result[key] = {
        satuan_items: Array.isArray(obj.satuan_items)
          ? (obj.satuan_items as StoredOrderItemsEntry['satuan_items'])
          : [],
        dry_clean_items: Array.isArray(obj.dry_clean_items)
          ? (obj.dry_clean_items as StoredOrderItemsEntry['dry_clean_items'])
          : [],
      };
    }
    return result;
  } catch {
    return {};
  }
}

export function saveOrderItems(
  orderId: string,
  items: { selectedSatuan: SelectedSatuanItem[]; selectedDryClean: SelectedSatuanItem[] }
): void {
  if (!orderId) return;
  if (typeof window === 'undefined' || !window.localStorage) return;

  const serializedSatuan = serializeSelectedSatuanItems(items.selectedSatuan);
  const serializedDryClean = serializeSelectedSatuanItems(items.selectedDryClean);
  if (serializedSatuan.length === 0 && serializedDryClean.length === 0) return;

  try {
    const store = readStore();
    delete store[orderId];
    store[orderId] = {
      satuan_items: serializedSatuan,
      dry_clean_items: serializedDryClean,
    };

    const entries = Object.entries(store);
    const bounded =
      entries.length > MAX_CACHED_ENTRIES
        ? Object.fromEntries(entries.slice(entries.length - MAX_CACHED_ENTRIES))
        : store;

    window.localStorage.setItem(ORDER_ITEMS_STORAGE_KEY, JSON.stringify(bounded));
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
}

export function getSavedOrderItems(
  orderId: string
): { selectedSatuan: SelectedSatuanItem[]; selectedDryClean: SelectedSatuanItem[] } | null {
  if (!orderId) return null;
  const store = readStore();
  const entry = store[orderId];
  if (!entry) return null;
  return {
    selectedSatuan: deserializeReceiptSatuanItems(entry.satuan_items),
    selectedDryClean: deserializeReceiptSatuanItems(entry.dry_clean_items),
  };
}
