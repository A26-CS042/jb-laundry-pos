import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { MessageCircle, Pencil, User, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useApp } from '../../context/AppContext';
import {
  AiInboxMessage,
  ChatPrefillData,
  ChatQuickChipItem,
  ChatWidgetMessage,
  LiveChatThreadMessage,
  TariffCatalog,
} from '../../types/pos';
import { formatWibDateTimeLabel, toWhatsAppLink } from '../../utils/format';
import {
  buildLocalChatReply,
  createWelcomeMessage,
  DEFAULT_QUICK_CHIPS,
  formatChatClock,
  OUTLET_WA_PHONE,
  resolveServerChatReply,
} from '../../utils/chatbotEngine';
import { DEFAULT_TARIFF_CATALOG } from '../../utils/pricing';
import {
  ChatMessageTurnInput,
  fetchCustomerChatSession,
  fetchTariffCatalog,
  mapBackendThreadToInboxMessage,
  markCustomerChatSessionRead,
  sendChatbotMessage,
  updateCustomerChatSessionName,
} from '../../services/posApi';
import { ChatHeaderWidget } from './ChatHeaderWidget';
import { ChatMessageBubble, ChatTypingBubble } from './ChatMessageBubble';
import { ChatComposerBar } from './ChatComposerBar';

const TEASER_STORAGE_KEY = 'jb_asisten_teaser_seen';
const CHAT_SESSION_STORAGE_KEY = 'jb_asisten_session_id';
const CHAT_NAME_STORAGE_KEY = 'jb_asisten_customer_name';
const VALID_SESSION_ID_REGEX = /^[a-zA-Z0-9._-]{12,120}$/;

function generateHighEntropyToken(): string {
  if (typeof crypto !== 'undefined') {
    if (typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

function createNewSessionId(): string {
  const generated = `sess-${generateHighEntropyToken()}`;
  try {
    localStorage.setItem(CHAT_SESSION_STORAGE_KEY, generated);
    sessionStorage.setItem(CHAT_SESSION_STORAGE_KEY, generated);
  } catch {
    // Abaikan error storage
  }
  return generated;
}

function getOrCreateSessionId(): string {
  try {
    const fromLocal = localStorage.getItem(CHAT_SESSION_STORAGE_KEY);
    if (fromLocal && VALID_SESSION_ID_REGEX.test(fromLocal)) return fromLocal;
    const fromSession = sessionStorage.getItem(CHAT_SESSION_STORAGE_KEY);
    if (fromSession && VALID_SESSION_ID_REGEX.test(fromSession)) {
      localStorage.setItem(CHAT_SESSION_STORAGE_KEY, fromSession);
      return fromSession;
    }
  } catch {
    // Abaikan error storage
  }
  return createNewSessionId();
}

function readStoredCustomerName(): string {
  try {
    const fromLocal = localStorage.getItem(CHAT_NAME_STORAGE_KEY);
    if (fromLocal && fromLocal.trim()) return fromLocal.trim();
    const fromSession = sessionStorage.getItem(CHAT_NAME_STORAGE_KEY);
    if (fromSession && fromSession.trim()) {
      localStorage.setItem(CHAT_NAME_STORAGE_KEY, fromSession.trim());
      return fromSession.trim();
    }
  } catch {
    // Abaikan error storage
  }
  return 'Pelanggan Web';
}

export function AsistenChatWidget(): JSX.Element | null {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    orders,
    isChatOpen,
    openChatWidget,
    closeChatWidget,
    pushToast,
  } = useApp();

  const pathname = location.pathname;
  const isCustomerHome = pathname === '/';
  const isHiddenRoute = !isCustomerHome;
  // Beranda sudah punya pintu chat di kolom lacak ("Tanya CS") dan seksi bantuan,
  // sehingga chat head mengambang tidak perlu tampil saat panel tertutup.
  const hasInlineChatEntry = isCustomerHome;

  const [sessionId, setSessionId] = useState<string>(() => getOrCreateSessionId());
  const [customerName, setCustomerName] = useState<string>(() => readStoredCustomerName());
  const [isEditingName, setIsEditingName] = useState<boolean>(false);
  const [nameDraft, setNameDraft] = useState<string>(() => readStoredCustomerName());

  const [hasOpenedOnce, setHasOpenedOnce] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(TEASER_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showTeaser, setShowTeaser] = useState<boolean>(false);
  const [teaserUnread, setTeaserUnread] = useState<number>(0);

  const [quickChips, setQuickChips] = useState<ChatQuickChipItem[]>(DEFAULT_QUICK_CHIPS);
  const [customerThread, setCustomerThread] = useState<AiInboxMessage | null>(null);
  const [pendingUserMsg, setPendingUserMsg] = useState<ChatWidgetMessage | null>(null);
  const [inputValue, setInputValue] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [tariffCatalog, setTariffCatalog] = useState<TariffCatalog>(DEFAULT_TARIFF_CATALOG);

  const welcomeMsgRef = useRef<ChatWidgetMessage>(createWelcomeMessage());
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const waAdminUrl = useMemo(
    () =>
      toWhatsAppLink(
        OUTLET_WA_PHONE,
        'Halo Admin JB Laundry, saya ingin bertanya mengenai layanan laundry.'
      ),
    []
  );

  // Sinkronkan tarif aktif (termasuk Cuci Saja Reguler Rp6.000/kg)
  useEffect(() => {
    if (isHiddenRoute) return;
    let active = true;
    fetchTariffCatalog().then((cat) => {
      if (active) setTariffCatalog(cat);
    });
    return () => {
      active = false;
    };
  }, [isHiddenRoute]);

  // Tampilkan teaser sekali per sesi beberapa detik setelah halaman dimuat
  useEffect(() => {
    if (isHiddenRoute || hasInlineChatEntry || hasOpenedOnce || isChatOpen) return;
    let alreadySeen = false;
    try {
      alreadySeen = sessionStorage.getItem(TEASER_STORAGE_KEY) === '1';
    } catch {
      alreadySeen = false;
    }
    if (alreadySeen) return;

    const timer = window.setTimeout(() => {
      setShowTeaser(true);
      setTeaserUnread((prev) => Math.max(1, prev));
    }, 2400);

    return () => window.clearTimeout(timer);
  }, [isHiddenRoute, hasInlineChatEntry, hasOpenedOnce, isChatOpen]);

  // Tutup panel saat menekan tombol Escape
  useEffect(() => {
    if (!isChatOpen) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        closeChatWidget();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isChatOpen, closeChatWidget]);

  // Tutup panel chat saat berpindah ke rute operasional kasir/pemilik atau rute tersembunyi
  useEffect(() => {
    if (isHiddenRoute && isChatOpen) {
      closeChatWidget();
    }
  }, [isHiddenRoute, isChatOpen, closeChatWidget]);

  // Muat dan sinkronkan thread sesi pelanggan dari PostgreSQL agar balasan admin tampil real-time lintas device
  const hasActiveServerThread = customerThread !== null;
  useEffect(() => {
    if (isHiddenRoute || !VALID_SESSION_ID_REGEX.test(sessionId)) return;

    let active = true;

    const pullSession = async (): Promise<void> => {
      if (document.hidden) return;
      const fetched = await fetchCustomerChatSession(sessionId);
      if (!active || !fetched) return;
      setCustomerThread(fetched);
      if (fetched.customerName && fetched.customerName !== 'Pelanggan Web') {
        setCustomerName((prev) => (prev === 'Pelanggan Web' ? fetched.customerName : prev));
      }
    };

    void pullSession();

    const shouldPoll = isChatOpen || hasActiveServerThread;
    if (!shouldPoll) {
      return () => {
        active = false;
      };
    }

    const pollIntervalMs = isChatOpen ? 4000 : 15000;
    const timer = window.setInterval(() => {
      void pullSession();
    }, pollIntervalMs);

    const onVisibilityOrFocus = (): void => {
      if (!document.hidden) {
        void pullSession();
      }
    };

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [isHiddenRoute, sessionId, isChatOpen, hasActiveServerThread]);

  const activeThread = customerThread;
  const isAiActiveForThread = activeThread ? (activeThread.aiEnabled ?? true) : true;

  const messages: ChatWidgetMessage[] = useMemo(() => {
    const base: ChatWidgetMessage[] = [welcomeMsgRef.current];
    if (activeThread?.messages && activeThread.messages.length > 0) {
      for (const m of activeThread.messages) {
        base.push({
          id: m.id,
          role: m.sender === 'customer' ? 'user' : m.sender === 'admin' ? 'admin' : 'bot',
          senderName: m.senderName,
          senderRole: m.senderRole,
          state: m.state ?? 'text',
          text: m.text,
          timeLabel: m.timeLabel,
          richBlock: m.richBlock,
          sourceMeta: m.sourceMeta,
        });
      }
    }
    if (pendingUserMsg) {
      base.push(pendingUserMsg);
    }
    return base;
  }, [activeThread, pendingUserMsg]);

  const adminUnreadCount = activeThread?.unreadByCustomer ?? 0;
  const displayUnreadCount = isChatOpen
    ? 0
    : adminUnreadCount > 0
    ? adminUnreadCount
    : teaserUnread;

  // Tandai pesan admin sudah dibaca saat widget terbuka
  useEffect(() => {
    if (isChatOpen) {
      setHasOpenedOnce(true);
      setShowTeaser(false);
      setTeaserUnread(0);
      try {
        sessionStorage.setItem(TEASER_STORAGE_KEY, '1');
      } catch {
        // Abaikan error sessionStorage
      }
      if (adminUnreadCount > 0) {
        setCustomerThread((prev) => (prev ? { ...prev, unreadByCustomer: 0 } : prev));
        void markCustomerChatSessionRead(sessionId);
      }
    }
  }, [isChatOpen, adminUnreadCount, sessionId]);

  // Auto-scroll ke pesan terbaru
  useEffect(() => {
    if (isChatOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isSending, isChatOpen]);

  // Sembunyikan chat head / widget pada rute operasional kasir & pemilik, form pick-up, & login
  if (isHiddenRoute) {
    return null;
  }

  const markTeaserSeen = (): void => {
    setHasOpenedOnce(true);
    setShowTeaser(false);
    setTeaserUnread(0);
    try {
      sessionStorage.setItem(TEASER_STORAGE_KEY, '1');
    } catch {
      // Abaikan error sessionStorage
    }
  };

  const handleOpenChat = (): void => {
    markTeaserSeen();
    openChatWidget();
  };

  const handleDismissTeaser = (e: React.MouseEvent): void => {
    e.stopPropagation();
    markTeaserSeen();
  };

  const handleToggleChatHead = (): void => {
    if (isChatOpen) {
      closeChatWidget();
    } else {
      handleOpenChat();
    }
  };

  const handleSaveName = (e: React.FormEvent): void => {
    e.preventDefault();
    const cleaned = nameDraft.trim() || 'Pelanggan Web';
    setCustomerName(cleaned);
    setNameDraft(cleaned);
    setIsEditingName(false);
    try {
      localStorage.setItem(CHAT_NAME_STORAGE_KEY, cleaned);
      sessionStorage.setItem(CHAT_NAME_STORAGE_KEY, cleaned);
    } catch {
      // Abaikan error storage
    }
    if (customerThread) {
      setCustomerThread((prev) => (prev ? { ...prev, customerName: cleaned } : prev));
      void updateCustomerChatSessionName(sessionId, cleaned);
    }
  };

  const handleResetChat = (): void => {
    if (customerThread && (customerThread.unreadByCustomer ?? 0) > 0) {
      void markCustomerChatSessionRead(sessionId);
    }
    const nextSession = createNewSessionId();
    welcomeMsgRef.current = createWelcomeMessage();
    setSessionId(nextSession);
    setCustomerThread(null);
    setPendingUserMsg(null);
    setQuickChips(DEFAULT_QUICK_CHIPS);
    setInputValue('');
    setIsOnline(true);
  };

  const handleOpenPickupForm = (prefill?: ChatPrefillData): void => {
    closeChatWidget();
    navigate('/pickup', { state: prefill ? { prefill } : undefined });
  };

  const handleOpenOrderReceipt = (orderId: string): void => {
    closeChatWidget();
    navigate(`/nota/${encodeURIComponent(orderId)}`);
  };

  const sendMessageText = async (rawText: string): Promise<void> => {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;

    const now = new Date();
    const clock = formatChatClock(now);
    const optimisticUser: ChatWidgetMessage = {
      id: `pending-user-${now.getTime()}`,
      role: 'user',
      state: 'sent',
      text: trimmed,
      timeLabel: clock,
    };

    setPendingUserMsg(optimisticUser);
    setInputValue('');

    const waitingForAdminOnly = !isAiActiveForThread;
    if (!waitingForAdminOnly) {
      setIsSending(true);
    }

    // Susun riwayat multi-turn untuk POST /api/v1/chat (CS042-57)
    const historyTurns: ChatMessageTurnInput[] = (activeThread?.messages ?? [])
      .filter(
        (m) =>
          (m.sender === 'customer' || m.sender === 'bot' || m.sender === 'admin') &&
          m.text.trim().length > 0
      )
      .slice(-12)
      .map((m) => ({
        role: m.sender === 'customer' ? 'user' : 'assistant',
        content: m.text.trim(),
      }));

    // Selalu kirim ke POST /api/v1/chat agar pesan pelanggan tersimpan di PostgreSQL meskipun AI dijeda admin.
    const apiResponse = await sendChatbotMessage(trimmed, sessionId, historyTurns, customerName);

    if (apiResponse) {
      setPendingUserMsg(null);
      setIsSending(false);

      if (apiResponse.ai_paused) {
        if (apiResponse.thread) {
          setCustomerThread(mapBackendThreadToInboxMessage(apiResponse.thread));
        }
        return;
      }

      const serverResult = resolveServerChatReply(apiResponse, trimmed, new Date());
      setQuickChips(serverResult.quickChips);
      setIsOnline(!serverResult.isFallback);

      if (apiResponse.thread) {
        setCustomerThread(mapBackendThreadToInboxMessage(apiResponse.thread));
      } else {
        const wibInfo = formatWibDateTimeLabel(now);
        const customerEntry: LiveChatThreadMessage = {
          id: `cust-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
          sender: 'customer',
          senderName: customerName,
          text: trimmed,
          timeLabel: wibInfo.timeLabel,
          dateTimeLabel: wibInfo.dateTimeLabel,
          state: 'sent',
        };
        const botEntry: LiveChatThreadMessage = {
          id: serverResult.botMessage.id,
          sender: 'bot',
          senderName: 'Asisten JB Laundry',
          text: serverResult.botMessage.text,
          timeLabel: serverResult.botMessage.timeLabel,
          state: serverResult.botMessage.state,
          richBlock: serverResult.botMessage.richBlock,
          sourceMeta: serverResult.botMessage.sourceMeta,
        };
        setCustomerThread((prev) => ({
          id: prev?.id ?? `local-${sessionId}`,
          initials: prev?.initials ?? 'PW',
          customerName,
          customerPhone: '',
          timeLabel: wibInfo.timeLabel,
          dateTimeLabel: wibInfo.dateTimeLabel,
          rawText: trimmed,
          intent: serverResult.intent,
          confidence: serverResult.confidence,
          isFallback: serverResult.isFallback,
          status: 'MENUNGGU_ADMIN',
          routeLabel: 'Web Chat Pelanggan -> Kotak Masuk Admin',
          suggestedReply: '',
          source: 'WEB_CHAT',
          sessionId,
          messages: [...(prev?.messages ?? []), customerEntry, botEntry],
          aiEnabled: prev?.aiEnabled ?? true,
          unreadByAdmin: (prev?.unreadByAdmin ?? 0) + 1,
          unreadByCustomer: prev?.unreadByCustomer ?? 0,
        }));
      }

      if (serverResult.complaintToLog) {
        pushToast(
          'info',
          `Tiket keluhan ${serverResult.complaintToLog.ticketCode}`,
          'Pesan diteruskan ke Admin di menu Chat Pelanggan.'
        );
      }
      return;
    }

    // Fallback saat backend benar-benar tidak terjangkau
    await new Promise((resolve) => window.setTimeout(resolve, 350));
    const wibInfo = formatWibDateTimeLabel(now);
    const customerEntry: LiveChatThreadMessage = {
      id: `cust-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: 'customer',
      senderName: customerName,
      text: trimmed,
      timeLabel: wibInfo.timeLabel,
      dateTimeLabel: wibInfo.dateTimeLabel,
      state: 'sent',
    };

    if (waitingForAdminOnly) {
      setPendingUserMsg(null);
      setIsSending(false);
      setIsOnline(false);
      setCustomerThread((prev) =>
        prev
          ? {
              ...prev,
              rawText: trimmed,
              messages: [...(prev.messages ?? []), customerEntry],
            }
          : prev
      );
      pushToast('error', 'Koneksi server terputus', 'Pesan belum terkirim ke admin. Periksa koneksi internet Anda.');
      return;
    }

    const localResult = buildLocalChatReply(trimmed, orders, tariffCatalog, new Date());
    const localBotEntry: LiveChatThreadMessage = {
      id: localResult.botMessage.id,
      sender: 'bot',
      senderName: 'Asisten JB Laundry',
      text: localResult.botMessage.text,
      timeLabel: localResult.botMessage.timeLabel,
      state: localResult.botMessage.state,
      richBlock: localResult.botMessage.richBlock,
      sourceMeta:
        localResult.botMessage.state === 'guardrail'
          ? undefined
          : localResult.botMessage.sourceMeta ?? 'FALLBACK',
    };

    setPendingUserMsg(null);
    setQuickChips(localResult.quickChips);
    setIsSending(false);
    setIsOnline(false);
    setCustomerThread((prev) => ({
      id: prev?.id ?? `local-${sessionId}`,
      initials: prev?.initials ?? 'PW',
      customerName,
      customerPhone: '',
      timeLabel: wibInfo.timeLabel,
      dateTimeLabel: wibInfo.dateTimeLabel,
      rawText: trimmed,
      intent: prev?.intent ?? 'TANYA_STATUS',
      confidence: 65,
      isFallback: true,
      status: 'MENUNGGU_ADMIN',
      routeLabel: 'Mode Fallback Lokal',
      suggestedReply: '',
      source: 'WEB_CHAT',
      sessionId,
      messages: [...(prev?.messages ?? []), customerEntry, localBotEntry],
      aiEnabled: prev?.aiEnabled ?? true,
      unreadByAdmin: prev?.unreadByAdmin ?? 0,
      unreadByCustomer: prev?.unreadByCustomer ?? 0,
    }));
  };

  const handleQuickChipClick = (chip: ChatQuickChipItem): void => {
    if (chip.action === 'OPEN_PICKUP') {
      handleOpenPickupForm(chip.prefill);
      return;
    }
    if (chip.prompt) {
      void sendMessageText(chip.prompt);
    }
  };

  return (
    <>
      {/* Panel Percakapan Asisten JB Laundry (Web floating 390x640, Mobile full-screen) */}
      {isChatOpen && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label="Asisten JB Laundry"
          className={cn(
            'no-print fixed z-50 bg-slate-50 flex flex-col overflow-hidden',
            'inset-0 h-[100dvh] w-full rounded-none',
            'md:inset-auto md:right-6 md:bottom-[96px] md:w-[390px] md:h-[640px] md:max-h-[calc(100vh-120px)] md:rounded-2xl md:border md:border-slate-200 md:shadow-[0_16px_48px_rgba(15,23,42,0.2)]'
          )}
        >
          <ChatHeaderWidget
            isOnline={isOnline}
            waAdminUrl={waAdminUrl}
            onReset={handleResetChat}
            onClose={closeChatWidget}
          />

          {/* Identitas Opsional Tanpa Login agar Admin mudah mengenali pelanggan */}
          <div className="bg-brand-50/70 border-b border-slate-200 px-3 py-1.5 flex items-center justify-between gap-2 text-xs shrink-0">
            {isEditingName ? (
              <form onSubmit={handleSaveName} className="flex items-center gap-1.5 w-full">
                <input
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  placeholder="Nama Anda (opsional)"
                  aria-label="Nama Anda (opsional)"
                  autoFocus
                  className="flex-1 min-w-0 h-7 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                />
                <button
                  type="submit"
                  className="h-7 px-2.5 rounded-md bg-brand-600 text-white font-semibold hover:bg-brand-800 shrink-0"
                >
                  Simpan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(customerName);
                    setIsEditingName(false);
                  }}
                  className="h-7 px-2 rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 shrink-0"
                >
                  Batal
                </button>
              </form>
            ) : (
              <>
                <div className="flex items-center gap-1.5 min-w-0 text-slate-600">
                  <User className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                  <span className="truncate">
                    Tanpa login · <strong className="text-slate-900">{customerName}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(customerName);
                    setIsEditingName(true);
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline shrink-0"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Ubah nama</span>
                </button>
              </>
            )}
          </div>

          {!isAiActiveForThread && (
            <div className="bg-amber-50 border-b border-amber-200 px-3 py-1.5 text-[11px] font-medium text-amber-900 shrink-0">
              Asisten AI sedang nonaktif · Percakapan ditangani langsung oleh tim JB Laundry.
            </div>
          )}

          {/* Messages Viewport */}
          <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 flex flex-col gap-2.5">
            {messages.map((msg) => (
              <ChatMessageBubble
                key={msg.id}
                message={msg}
                onOpenPickup={handleOpenPickupForm}
                onOpenOrder={handleOpenOrderReceipt}
                onRetry={(prompt) => void sendMessageText(prompt)}
                waAdminUrl={waAdminUrl}
              />
            ))}
            {isSending && <ChatTypingBubble />}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Action Chips Bar */}
          <div className="bg-white border-t border-slate-200 px-2.5 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {quickChips.map((chip) => {
              const isCtx = chip.variant === 'contextual';
              return (
                <button
                  key={chip.id}
                  type="button"
                  disabled={isSending}
                  onClick={() => handleQuickChipClick(chip)}
                  className={cn(
                    'h-[34px] px-3 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-all active:scale-[0.98] disabled:opacity-50',
                    isCtx
                      ? 'bg-brand-600 hover:bg-brand-800 text-white font-semibold'
                      : 'bg-white border border-slate-300 hover:bg-slate-50 text-slate-600'
                  )}
                >
                  {isCtx ? `${chip.label} ->` : chip.label}
                </button>
              );
            })}
          </div>

          <ChatComposerBar
            value={inputValue}
            isSending={isSending}
            onChange={setInputValue}
            onSubmit={() => void sendMessageText(inputValue)}
          />
        </section>
      )}

      {/* Teaser Pill + Chat Head Floating Button */}
      <div
        className={cn(
          'no-print fixed right-4 md:right-6 z-40 items-center gap-3',
          'bottom-6',
          isChatOpen ? 'hidden md:flex' : hasInlineChatEntry ? 'hidden' : 'flex'
        )}
      >
        {!isChatOpen && showTeaser && (
          <div
            role="button"
            tabIndex={0}
            onClick={handleOpenChat}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleOpenChat();
              }
            }}
            className="bg-white border border-slate-200 rounded-[14px] pl-3.5 pr-2.5 py-2.5 shadow-[0_6px_9px_rgba(15,23,42,0.14)] flex items-center gap-2.5 cursor-pointer hover:bg-slate-50 transition-colors max-w-[240px]"
          >
            <p className="text-[13px] font-medium text-slate-900 leading-[18px]">
              Halo Kak! Mau tanya admin atau lacak cucian?
            </p>
            <button
              type="button"
              onClick={handleDismissTeaser}
              aria-label="Tutup pesan sapaan"
              className="w-5 h-5 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={handleToggleChatHead}
          aria-label={isChatOpen ? 'Tutup Asisten JB Laundry' : 'Buka Asisten JB Laundry'}
          aria-expanded={isChatOpen}
          className={cn(
            'relative rounded-full flex items-center justify-center transition-[transform,background-color] duration-150 ease-out active:scale-[0.98] shrink-0',
            'w-[56px] h-[56px] md:w-[60px] md:h-[60px]',
            'shadow-[0_8px_12px_rgba(15,23,42,0.22)]',
            isChatOpen
              ? 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
              : 'bg-brand-600 hover:bg-brand-800 text-white'
          )}
        >
          {isChatOpen ? (
            <X className="w-[22px] h-[22px] md:w-6 md:h-6" />
          ) : (
            <MessageCircle className="w-[26px] h-[26px] md:w-7 md:h-7" />
          )}

          {!isChatOpen && displayUnreadCount > 0 && (
            <span className="absolute -top-1 right-0 w-[22px] h-[22px] rounded-full bg-red-600 border-2 border-white text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
              {displayUnreadCount > 9 ? '9+' : displayUnreadCount}
            </span>
          )}
        </button>
      </div>
    </>
  );
}

export default AsistenChatWidget;
