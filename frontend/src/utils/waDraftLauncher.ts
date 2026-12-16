import { GenerateAiDraftMessageRequest } from '../types/pos';
import { generateAiDraftMessage } from '../services/posApi';
import { toWhatsAppLink } from './format';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value?: string | null): boolean {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

export interface OpenWhatsAppDraftParams {
  request: GenerateAiDraftMessageRequest;
  fallbackPhone: string;
  fallbackMessage: string;
  preOpenedWindow?: Window | null;
}

export interface OpenWhatsAppDraftResult {
  url: string;
  draftText: string;
  usedAiApi: boolean;
  isFallback: boolean;
  popupBlocked: boolean;
}

/**
 * Mengambil draf WhatsApp dari POST /api/v1/ai/draft-message lalu membukanya di tab WhatsApp.
 * Memanfaatkan pre-opened tab sinkron bila tersedia agar tidak terblokir popup blocker browser,
 * dan otomatis jatuh kembali ke template lokal jika backend sedang offline atau timeout.
 */
export async function openWhatsAppDraft({
  request,
  fallbackPhone,
  fallbackMessage,
  preOpenedWindow,
}: OpenWhatsAppDraftParams): Promise<OpenWhatsAppDraftResult> {
  const popup = preOpenedWindow !== undefined ? preOpenedWindow : window.open('', '_blank');
  if (popup) {
    try {
      popup.opener = null;
    } catch {
      // Abaikan jika browser membatasi akses property opener
    }
  }

  let draftText = fallbackMessage;
  let url = toWhatsAppLink(fallbackPhone, fallbackMessage);
  let usedAiApi = false;
  let isFallback = true;

  try {
    const res = await generateAiDraftMessage(request);
    usedAiApi = true;
    isFallback = Boolean(res.is_fallback);
    if (res.draft_text && res.draft_text.trim()) {
      draftText = res.draft_text.trim();
    }
    url = res.wa_link && res.wa_link.trim() ? res.wa_link : toWhatsAppLink(fallbackPhone, draftText);
  } catch {
    // Gunakan pesan fallback lokal jika endpoint AI draft gagal dijangkau
  }

  let popupBlocked = false;
  if (popup && !popup.closed) {
    popup.location.href = url;
  } else {
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) {
      popupBlocked = true;
    }
  }

  return {
    url,
    draftText,
    usedAiApi,
    isFallback,
    popupBlocked,
  };
}
