import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Globe,
  Loader2,
  MessageSquare,
  PhoneCall,
  QrCode,
  ScanText,
  Send,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { PickupOpsTabs } from '../components/pos/PickupOpsHeader';
import { PickupQrModal } from '../components/pos/PickupQrModal';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { AiInboxMessage, AiInboxStatus, AiIntentType, PickupQueueItem } from '../types/pos';
import {
  formatIndonesianDateInfo,
  generateDraftOrderCode,
  toWhatsAppLink,
} from '../utils/format';
import { buildIntentAutoReply, parsePickupNoteLocally } from '../utils/pickupAi';
import { parseWhatsAppChat } from '../services/posApi';
import { getPublicPickupUrl, OUTLET_OWNER_NAME } from '../config/outlet';

type IntentFilter = 'ALL' | 'WEB_CHAT' | 'PEMESANAN' | 'TANYA_LAYANAN' | 'KELUHAN' | 'LAINNYA';

const INTENT_BADGES: Record<
  AiIntentType,
  { label: string; variant: 'info' | 'warning' | 'danger' | 'neutral' | 'success'; route: string }
> = {
  PEMESANAN: {
    label: 'Pemesanan',
    variant: 'info',
    route: 'Form Pick-Up Publik -> Antrean Pick-Up Kasir -> Timbang & Nota Digital',
  },
  TANYA_TARIF: {
    label: 'Tanya Tarif / Layanan',
    variant: 'info',
    route: 'Sistem RAG Katalog Tarif & SOP -> Jawaban Otomatis',
  },
  TANYA_STATUS: {
    label: 'Tanya Status',
    variant: 'info',
    route: 'Sistem RAG Status & Nota Digital -> Jawaban Otomatis',
  },
  KELUHAN: {
    label: 'Keluhan',
    variant: 'danger',
    route: `Eskalasi ke Owner (${OUTLET_OWNER_NAME}) -> Ditangani Manual`,
  },
  OUT_OF_DOMAIN: {
    label: 'Di Luar Topik',
    variant: 'neutral',
    route: 'Pesan di luar topik layanan laundry',
  },
};

const STATUS_LABELS: Record<
  AiInboxStatus,
  { label: string; variant: 'info' | 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  MENUNGGU_FORM: { label: 'Menunggu Form', variant: 'warning' },
  MENUNGGU_ADMIN: { label: 'Menunggu Admin', variant: 'warning' },
  DIBALAS_ADMIN: { label: 'Dibalas Admin', variant: 'success' },
  DIJAWAB_OTOMATIS: { label: 'Dijawab Otomatis', variant: 'success' },
  ESKALASI_OWNER: { label: 'Eskalasi Owner', variant: 'danger' },
  DITOLAK_SOPAN: { label: 'Ditolak Sopan', variant: 'neutral' },
  MASUK_ANTREAN: { label: 'Masuk Antrean Pick-Up', variant: 'info' },
};

export function AiIntentChatPage(): JSX.Element {
  const navigate = useNavigate();
  const {
    pickupQueue,
    aiInbox,
    addAiInboxMessage,
    updateAiInboxStatus,
    markOwnerNotified,
    sendAdminReplyToChat,
    markAdminInboxRead,
    addPickupQueueItem,
    pushToast,
  } = useApp();

  const [filter, setFilter] = useState<IntentFilter>('ALL');
  const [selectedId, setSelectedId] = useState<string>(() => aiInbox[0]?.id ?? '');
  const [composerOpen, setComposerOpen] = useState<boolean>(false);
  const [rawInput, setRawInput] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [customReplies, setCustomReplies] = useState<Record<string, string>>({});
  const [qrOpen, setQrOpen] = useState<boolean>(false);
  const timelineEndRef = useRef<HTMLDivElement | null>(null);

  const now = useMemo(() => new Date(), []);
  const dateInfo = useMemo(() => formatIndonesianDateInfo(now), [now]);
  const pickupUrl = getPublicPickupUrl();

  const webChatCount = useMemo(
    () => aiInbox.filter((m) => m.source === 'WEB_CHAT').length,
    [aiInbox]
  );

  const filteredMessages = useMemo(() => {
    return aiInbox.filter((msg) => {
      if (filter === 'ALL') return true;
      if (filter === 'WEB_CHAT') return msg.source === 'WEB_CHAT';
      if (filter === 'PEMESANAN') return msg.intent === 'PEMESANAN';
      if (filter === 'TANYA_LAYANAN')
        return msg.intent === 'TANYA_TARIF' || msg.intent === 'TANYA_STATUS';
      if (filter === 'KELUHAN') return msg.intent === 'KELUHAN';
      return msg.intent === 'OUT_OF_DOMAIN';
    });
  }, [aiInbox, filter]);

  const selectedMsg: AiInboxMessage | null = useMemo(() => {
    if (filteredMessages.length === 0) return null;
    return filteredMessages.find((m) => m.id === selectedId) ?? filteredMessages[0];
  }, [filteredMessages, selectedId]);

  const isSelectedWebChat = selectedMsg?.source === 'WEB_CHAT';
  const hasAdminRepliedWebChat = Boolean(
    selectedMsg?.messages?.some((m) => m.sender === 'admin')
  );

  const activeReply = selectedMsg
    ? customReplies[selectedMsg.id] ??
      (isSelectedWebChat && hasAdminRepliedWebChat ? '' : selectedMsg.suggestedReply)
    : '';

  // Tandai sudah dibaca oleh admin saat percakapan dipilih
  useEffect(() => {
    if (selectedMsg && (selectedMsg.unreadByAdmin ?? 0) > 0) {
      markAdminInboxRead(selectedMsg.id);
    }
  }, [selectedMsg, markAdminInboxRead]);

  // Auto-scroll timeline percakapan live saat ada pesan baru
  useEffect(() => {
    if (selectedMsg?.messages && selectedMsg.messages.length > 0) {
      timelineEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedMsg?.id, selectedMsg?.messages?.length]);

  const handleAnalyzeNewChat = async (): Promise<void> => {
    if (!rawInput.trim() || rawInput.trim().length < 3) {
      pushToast('error', 'Pesan kosong', 'Tempel pesan WhatsApp pelanggan terlebih dahulu.');
      return;
    }

    setIsAnalyzing(true);
    const parsed = await parseWhatsAppChat(rawInput);
    setIsAnalyzing(false);

    const status: AiInboxStatus =
      parsed.intent === 'PEMESANAN'
        ? 'MENUNGGU_FORM'
        : parsed.intent === 'KELUHAN'
        ? 'ESKALASI_OWNER'
        : parsed.intent === 'OUT_OF_DOMAIN'
        ? 'DITOLAK_SOPAN'
        : 'DIJAWAB_OTOMATIS';

    const name = parsed.customerName || 'Pelanggan WA';
    const initials = name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');

    const newItem: AiInboxMessage = {
      id: `inbox-${Date.now()}`,
      initials: initials || 'WA',
      customerName: name,
      customerPhone: parsed.customerPhone || '081200000099',
      timeLabel: dateInfo.timeWib.replace(' WIB', ''),
      rawText: rawInput.trim(),
      intent: parsed.intent,
      confidence: parsed.confidence,
      isFallback: parsed.isFallback,
      status,
      routeLabel: INTENT_BADGES[parsed.intent].route,
      suggestedReply: buildIntentAutoReply(
        parsed.intent,
        name,
        pickupUrl,
        parsed.estimatedWeightKg
      ),
      extractedDraft: parsed,
    };

    addAiInboxMessage(newItem);
    setFilter('ALL');
    setSelectedId(newItem.id);
    setComposerOpen(false);
    pushToast(
      'success',
      `Intent: ${INTENT_BADGES[parsed.intent].label}`,
      newItem.routeLabel
    );
  };

  const handleMoveToPickupQueue = (msg: AiInboxMessage): void => {
    const orderCode = generateDraftOrderCode(pickupQueue.length + 17, now);
    const locationType = /pos|wisma/i.test(msg.rawText) ? 'POS_WISMA_SANI' : 'RUMAH';
    const { detectedSatuan, aiTags } = parsePickupNoteLocally(msg.rawText, locationType);

    const queueItem: PickupQueueItem = {
      id: `pickup-${Date.now()}`,
      orderCode,
      receivedTime: msg.timeLabel,
      customerName: msg.customerName,
      customerPhone: msg.customerPhone,
      locationType,
      pickupLocation:
        msg.extractedDraft?.pickupAddress ||
        (locationType === 'POS_WISMA_SANI' ? 'Pos Wisma Sani' : 'Alamat dari Chat WA'),
      bagType: 'LAINNYA',
      bagLabel: 'Dari Chat WA',
      checklist: [],
      totalPieces: 0,
      detectedSatuan,
      note: msg.extractedDraft?.notes || msg.rawText,
      aiTags,
      status: 'MENUNGGU_JEMPUT',
    };

    addPickupQueueItem(queueItem);
    updateAiInboxStatus(msg.id, 'MASUK_ANTREAN');
    pushToast(
      'success',
      `Masuk ke Antrean Pick-Up (#${orderCode})`,
      `${msg.customerName} masuk antrean menunggu jemput.`
    );
    navigate('/antrean-pickup');
  };

  const handleCopyReply = async (): Promise<void> => {
    if (!activeReply) return;
    try {
      await navigator.clipboard.writeText(activeReply);
      pushToast('success', 'Balasan disalin', 'Teks bebas emoji siap dikirim ke pelanggan.');
    } catch {
      pushToast('error', 'Gagal menyalin', 'Clipboard tidak diizinkan browser.');
    }
  };

  const handleSendAdminLiveReply = (): void => {
    if (!selectedMsg) return;
    const trimmed = activeReply.trim();
    if (!trimmed) {
      pushToast('error', 'Balasan kosong', 'Tulis balasan untuk pelanggan terlebih dahulu.');
      return;
    }

    sendAdminReplyToChat(selectedMsg.id, trimmed);
    setCustomReplies((prev) => ({ ...prev, [selectedMsg.id]: '' }));
    pushToast(
      'success',
      `Balasan terkirim ke ${selectedMsg.customerName}`,
      'Pesan langsung tampil pada bubble chat pelanggan.'
    );
  };

  return (
    <AppShell
      pageTitle="Antrean Pick-Up & Order Masuk"
      pageSubtitle={`${dateInfo.headerDate} · pesanan dari form pick-up & chat WhatsApp`}
      headerRight={
        <div className="flex items-center gap-2.5">
          <Button
            variant="secondary"
            size="md"
            onClick={() => setComposerOpen((v) => !v)}
          >
            <ScanText className="w-4 h-4 text-brand-600" />
            <span>{composerOpen ? 'Tutup Simulasi Chat' : 'Uji / Tempel Chat WA'}</span>
          </Button>
          <Button variant="primary" size="md" onClick={() => setQrOpen(true)}>
            <QrCode className="w-4 h-4" />
            <span>Bagikan Link / QR Form Pick-Up</span>
          </Button>
        </div>
      }
      mobileHeaderRight={
        <button
          type="button"
          onClick={() => setQrOpen(true)}
          aria-label="Bagikan Link atau QR Form Pick-Up"
          className="w-9 h-9 rounded-lg bg-brand-600 text-white flex items-center justify-center shrink-0"
        >
          <QrCode className="w-4 h-4" />
        </button>
      }
    >
      <PickupOpsTabs pickupCount={pickupQueue.length} aiInboxCount={aiInbox.length} />

      {/* Form Simulasi / Tempel Chat WA (Opsional) */}
      {composerOpen && (
        <section className="mb-5 bg-white border border-brand-200 rounded-xl p-4 flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Tempel Pesan WhatsApp Customer
          </h2>
          <textarea
            rows={3}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder="Tempel chat WhatsApp pelanggan di sini..."
            className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900 focus:outline-none focus:border-brand-600 focus:bg-white"
          />
          <div className="flex items-center justify-end">
            <Button
              variant="primary"
              size="sm"
              disabled={isAnalyzing}
              onClick={handleAnalyzeNewChat}
            >
              {isAnalyzing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{isAnalyzing ? 'Menganalisis...' : 'Analisis Pesan'}</span>
            </Button>
          </div>
        </section>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {(
          [
            { key: 'ALL', label: `Semua (${aiInbox.length})` },
            { key: 'WEB_CHAT', label: `Web Chat (${webChatCount})` },
            { key: 'PEMESANAN', label: 'Pemesanan' },
            { key: 'TANYA_LAYANAN', label: 'Tanya Layanan' },
            { key: 'KELUHAN', label: 'Keluhan' },
            { key: 'LAINNYA', label: 'Lainnya' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={cn(
              'h-9 px-3.5 rounded-full border text-[13px] transition-colors',
              filter === tab.key
                ? 'bg-brand-600 border-brand-600 text-white font-semibold'
                : 'bg-white border-slate-300 text-slate-600 font-medium hover:bg-slate-50'
            )}
          >
            {tab.label}
          </button>
        ))}

        <button
          type="button"
          onClick={() => setComposerOpen((v) => !v)}
          className="lg:hidden h-9 px-3.5 rounded-full border border-brand-200 bg-brand-50 text-brand-700 text-[13px] font-semibold"
        >
          + Uji Chat WA
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_440px] gap-5 lg:gap-6 items-start">
        {/* Kolom Kiri: Daftar Pesan Web Chat, WA & Intent */}
        <section
          aria-label="Kotak masuk AI Intent dan Chat Pelanggan"
          className="flex flex-col gap-3 min-w-0"
        >
          {filteredMessages.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center flex flex-col items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-brand-50 text-brand-600 flex items-center justify-center">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-md">
                <p className="text-sm font-semibold text-slate-900">
                  {aiInbox.length === 0
                    ? 'Kotak masuk AI & Chat Pelanggan masih kosong'
                    : 'Belum ada percakapan pada kategori ini'}
                </p>
                <p className="text-xs text-slate-500 leading-[18px]">
                  Chat pelanggan dari halaman utama (`/`) akan otomatis masuk ke sini, atau Anda
                  dapat menempel pesan WhatsApp untuk dianalisis AI.
                </p>
              </div>
              {aiInbox.length === 0 && !composerOpen && (
                <Button variant="secondary" size="sm" onClick={() => setComposerOpen(true)}>
                  <ScanText className="w-4 h-4 text-brand-600" />
                  <span>Uji / Tempel Chat WA</span>
                </Button>
              )}
            </div>
          ) : (
            filteredMessages.map((msg) => {
              const isSelected = selectedMsg?.id === msg.id;
              const intentMeta = INTENT_BADGES[msg.intent];
              const statusMeta = STATUS_LABELS[msg.status];
              const isWebChat = msg.source === 'WEB_CHAT';
              const unread = msg.unreadByAdmin ?? 0;

              return (
                <article
                  key={msg.id}
                  onClick={() => {
                    setSelectedId(msg.id);
                    if (unread > 0) markAdminInboxRead(msg.id);
                  }}
                  className={cn(
                    'bg-white rounded-xl p-4 flex flex-col gap-2.5 cursor-pointer transition-all',
                    isSelected
                      ? 'border-2 border-brand-600 shadow-xs'
                      : unread > 0
                      ? 'border border-brand-300 bg-brand-50/20 hover:border-brand-400'
                      : 'border border-slate-200 hover:border-slate-300'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-brand-100 text-brand-800 flex items-center justify-center text-xs font-bold shrink-0">
                        {msg.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-sm font-semibold text-slate-900 truncate">
                            {msg.customerName}
                          </h3>
                          {isWebChat && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                              <Globe className="w-2.5 h-2.5" />
                              <span>Web Chat</span>
                            </span>
                          )}
                          {unread > 0 && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold tabular-nums">
                              {unread} baru
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {msg.customerPhone} · {msg.timeLabel}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                      <Badge variant={intentMeta.variant}>{intentMeta.label}</Badge>
                      {msg.status !== 'DITOLAK_SOPAN' && (
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                      )}
                      {msg.ownerNotified && (
                        <Badge variant="info">Owner Sudah Dihubungi</Badge>
                      )}
                      {msg.isFallback && <Badge variant="warning">Fallback Lokal</Badge>}
                      {msg.extractedDraft?.needsManualReview && (
                        <Badge variant="danger">Perlu Review Manual</Badge>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 leading-[21px]">“{msg.rawText}”</p>
                </article>
              );
            })
          )}
        </section>

        {/* Kolom Kanan: Detail Router & Aksi Balasan */}
        <aside className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4 lg:sticky lg:top-[96px]">
          {!selectedMsg ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Pilih pesan pelanggan untuk melihat riwayat chat dan membalasnya.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-500">
                    {isSelectedWebChat ? 'Live Chat Pelanggan (Tanpa Login)' : 'Detail AI Intent Router'}
                  </p>
                  <h2 className="text-base font-semibold text-slate-900">
                    {selectedMsg.customerName}
                  </h2>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap justify-end">
                  <Badge variant={INTENT_BADGES[selectedMsg.intent].variant}>
                    {INTENT_BADGES[selectedMsg.intent].label}
                  </Badge>
                  <span
                    role="status"
                    title={
                      selectedMsg.isFallback
                        ? 'AI tidak terhubung (Fallback lokal)'
                        : 'AI terhubung (Live)'
                    }
                    aria-label={
                      selectedMsg.isFallback
                        ? 'AI tidak terhubung (Fallback lokal)'
                        : 'AI terhubung (Live)'
                    }
                    className={cn(
                      'inline-block w-2.5 h-2.5 rounded-full ring-4',
                      selectedMsg.isFallback
                        ? 'bg-rose-500 ring-rose-500/20'
                        : 'bg-emerald-500 ring-emerald-500/20'
                    )}
                  />
                  {selectedMsg.ownerNotified && (
                    <Badge variant="info">Owner Sudah Dihubungi</Badge>
                  )}
                  {selectedMsg.extractedDraft?.needsManualReview && (
                    <Badge variant="danger">Perlu Review Manual</Badge>
                  )}
                </div>
              </div>

              {/* Timeline Percakapan 2-Arah atau Pesan Tunggal */}
              {selectedMsg.messages && selectedMsg.messages.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  <p className="text-xs font-semibold text-slate-500">
                    Riwayat Percakapan ({selectedMsg.messages.length} pesan)
                  </p>
                  <div className="max-h-[240px] overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-col gap-2">
                    {selectedMsg.messages.map((entry) => {
                      const isAdminMsg = entry.sender === 'admin';
                      const isBotMsg = entry.sender === 'bot';
                      return (
                        <div
                          key={entry.id}
                          className={cn(
                            'flex flex-col max-w-[88%] rounded-xl px-3 py-2 text-xs leading-[18px]',
                            isAdminMsg
                              ? 'self-end bg-brand-600 text-white rounded-br-[4px]'
                              : isBotMsg
                              ? 'self-start bg-blue-50 border border-blue-200 text-slate-800 rounded-bl-[4px]'
                              : 'self-start bg-white border border-slate-200 text-slate-900 rounded-bl-[4px]'
                          )}
                        >
                          <span
                            className={cn(
                              'text-[10px] font-semibold mb-0.5',
                              isAdminMsg
                                ? 'text-blue-100'
                                : isBotMsg
                                ? 'text-brand-700'
                                : 'text-slate-500'
                            )}
                          >
                            {isAdminMsg
                              ? `Admin (${entry.senderName || 'Kasir'})`
                              : isBotMsg
                              ? 'Asisten AI (Otomatis)'
                              : entry.senderName || selectedMsg.customerName}{' '}
                            · {entry.timeLabel}
                          </span>
                          <p className="whitespace-pre-wrap break-words">{entry.text}</p>
                        </div>
                      );
                    })}
                    <div ref={timelineEndRef} />
                  </div>
                </div>
              ) : (
                <div className="bg-slate-50 rounded-lg px-3.5 py-2.5">
                  <p className="text-xs font-semibold text-slate-500 mb-1">Pesan Pelanggan</p>
                  <p className="text-sm text-slate-900 leading-[21px]">{selectedMsg.rawText}</p>
                </div>
              )}

              {/* Composer Balasan */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="ai-reply-textarea"
                    className="text-[13px] font-semibold text-slate-600"
                  >
                    {isSelectedWebChat
                      ? 'Balas Langsung ke Chat Pelanggan (Zero-Emoji)'
                      : 'Draf Balasan WhatsApp (Zero-Emoji)'}
                  </label>
                  <button
                    type="button"
                    onClick={handleCopyReply}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin</span>
                  </button>
                </div>
                <textarea
                  id="ai-reply-textarea"
                  rows={4}
                  value={activeReply}
                  placeholder={
                    isSelectedWebChat
                      ? 'Ketik balasan admin untuk pelanggan... (Ctrl+Enter untuk kirim)'
                      : 'Tulis balasan untuk pelanggan...'
                  }
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      handleSendAdminLiveReply();
                    }
                  }}
                  onChange={(e) =>
                    setCustomReplies((prev) => ({
                      ...prev,
                      [selectedMsg.id]: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 text-[13px] text-slate-900 leading-[19.5px] focus:outline-none focus:border-brand-600"
                />
              </div>

              {/* Aksi utama sesuai sumber chat & intent */}
              <div className="flex flex-col gap-2">
                {isSelectedWebChat && (
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={handleSendAdminLiveReply}
                    className="w-full"
                  >
                    <Send className="w-4 h-4" />
                    <span>Kirim Balasan ke Pelanggan</span>
                  </Button>
                )}

                {selectedMsg.intent === 'PEMESANAN' && selectedMsg.extractedDraft && (
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={() =>
                      navigate('/kasir', {
                        state: {
                          prefillDraft: selectedMsg.extractedDraft,
                          rawWhatsappText: selectedMsg.rawText,
                        },
                      })
                    }
                    className="w-full"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Autofill ke Form Kasir POS</span>
                  </Button>
                )}

                {selectedMsg.intent === 'PEMESANAN' &&
                  selectedMsg.status !== 'MASUK_ANTREAN' && (
                    <Button
                      variant={
                        isSelectedWebChat || selectedMsg.extractedDraft ? 'secondary' : 'primary'
                      }
                      size="lg"
                      onClick={() => handleMoveToPickupQueue(selectedMsg)}
                      className="w-full"
                    >
                      <ArrowRight className="w-4 h-4" />
                      <span>Masukkan ke Antrean Pick-Up</span>
                    </Button>
                  )}

                {selectedMsg.intent === 'PEMESANAN' &&
                  selectedMsg.status === 'MASUK_ANTREAN' && (
                    <Link
                      to="/antrean-pickup"
                      className="w-full h-11 rounded-lg bg-brand-50 border border-brand-200 text-brand-800 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-brand-100"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Sudah di Antrean Pick-Up · Buka Sekarang</span>
                    </Link>
                  )}

                {selectedMsg.intent === 'KELUHAN' && (
                  <Button
                    variant={selectedMsg.ownerNotified ? 'secondary' : 'danger'}
                    size="md"
                    disabled={Boolean(selectedMsg.ownerNotified)}
                    onClick={() => {
                      markOwnerNotified(selectedMsg.id);
                      pushToast(
                        'info',
                        'Laporan ke Owner tercatat',
                        `${OUTLET_OWNER_NAME} ditandai sudah dihubungi untuk menangani keluhan ini.`
                      );
                    }}
                    className="w-full"
                  >
                    {selectedMsg.ownerNotified ? (
                      <CheckCircle2 className="w-4 h-4 text-sky-600" />
                    ) : (
                      <PhoneCall className="w-4 h-4" />
                    )}
                    <span>{selectedMsg.ownerNotified ? 'Owner Sudah Dihubungi' : 'Laporan ke Owner'}</span>
                  </Button>
                )}

                {!isSelectedWebChat && (
                  <a
                    href={toWhatsAppLink(selectedMsg.customerPhone, activeReply)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      'w-full h-11 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 transition-colors',
                      selectedMsg.intent === 'PEMESANAN' || selectedMsg.intent === 'KELUHAN'
                        ? 'border border-green-600 bg-white text-green-700 hover:bg-green-50'
                        : 'bg-brand-600 text-white hover:bg-brand-800'
                    )}
                  >
                    <Send className="w-4 h-4" />
                    <span>Kirim Balasan via WhatsApp</span>
                  </a>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      <PickupQrModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        onCopySuccess={() =>
          pushToast('success', 'Link form pick-up disalin', 'Siap dibagikan ke pelanggan.')
        }
      />
    </AppShell>
  );
}

export default AiIntentChatPage;
