import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Copy,
  MessageSquare,
  PhoneCall,
  QrCode,
  Send,
} from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { PickupQrModal } from '../components/pos/PickupQrModal';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { AiInboxMessage, AiInboxStatus, AiIntentType } from '../types/pos';
import { formatIndonesianDateInfo } from '../utils/format';
import { parsePickupNoteLocally } from '../utils/pickupAi';
import { OUTLET_OWNER_NAME } from '../config/outlet';

type IntentFilter = 'ALL' | 'PEMESANAN' | 'TANYA_LAYANAN' | 'KELUHAN' | 'LAINNYA';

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
    route: 'Katalog Tarif & Info Layanan -> Draf Balasan Siap Kirim',
  },
  TANYA_STATUS: {
    label: 'Tanya Status',
    variant: 'info',
    route: 'Cek Status Nota Pelanggan -> Draf Balasan Siap Kirim',
  },
  KELUHAN: {
    label: 'Keluhan',
    variant: 'danger',
    route: `Teruskan ke Pemilik (${OUTLET_OWNER_NAME}) -> Ditangani Manual`,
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
  MENUNGGU_ADMIN: { label: 'Menunggu Respon', variant: 'warning' },
  DIBALAS_ADMIN: { label: 'Terbalas', variant: 'success' },
  DIJAWAB_OTOMATIS: { label: 'Siap Dibalas', variant: 'info' },
  ESKALASI_OWNER: { label: 'Eskalasi Owner', variant: 'danger' },
  DITOLAK_SOPAN: { label: 'Ditolak Sopan', variant: 'neutral' },
  MASUK_ANTREAN: { label: 'Masuk Antrean Pick-Up', variant: 'info' },
};

export function AiIntentChatPage(): JSX.Element {
  const navigate = useNavigate();
  const {
    user,
    aiInbox,
    refreshAiInbox,
    updateAiInboxStatus,
    markOwnerNotified,
    sendAdminReplyToChat,
    toggleChatAi,
    markAdminInboxRead,
    addPickupQueueItem,
    pushToast,
  } = useApp();

  const webChatInbox = useMemo(
    () => aiInbox.filter((msg) => msg.source === 'WEB_CHAT'),
    [aiInbox]
  );

  const [filter, setFilter] = useState<IntentFilter>('ALL');
  const [selectedId, setSelectedId] = useState<string>(() => webChatInbox[0]?.id ?? '');
  const [customReplies, setCustomReplies] = useState<Record<string, string>>({});
  const [isSendingReply, setIsSendingReply] = useState<boolean>(false);
  const [isMovingToPickup, setIsMovingToPickup] = useState<boolean>(false);
  const [qrOpen, setQrOpen] = useState<boolean>(false);
  const timelineContainerRef = useRef<HTMLDivElement | null>(null);

  const now = useMemo(() => new Date(), []);
  const dateInfo = useMemo(() => formatIndonesianDateInfo(now), [now]);

  useEffect(() => {
    void refreshAiInbox();
  }, [refreshAiInbox]);

  const filterCounts = useMemo(() => {
    let pemesanan = 0;
    let tanyaLayanan = 0;
    let keluhan = 0;
    let lainnya = 0;

    for (const msg of webChatInbox) {
      if (msg.intent === 'PEMESANAN') pemesanan += 1;
      else if (msg.intent === 'TANYA_TARIF' || msg.intent === 'TANYA_STATUS') tanyaLayanan += 1;
      else if (msg.intent === 'KELUHAN') keluhan += 1;
      else lainnya += 1;
    }

    return {
      ALL: webChatInbox.length,
      PEMESANAN: pemesanan,
      TANYA_LAYANAN: tanyaLayanan,
      KELUHAN: keluhan,
      LAINNYA: lainnya,
    };
  }, [webChatInbox]);

  const filteredMessages = useMemo(() => {
    return webChatInbox.filter((msg) => {
      if (filter === 'ALL') return true;
      if (filter === 'PEMESANAN') return msg.intent === 'PEMESANAN';
      if (filter === 'TANYA_LAYANAN')
        return msg.intent === 'TANYA_TARIF' || msg.intent === 'TANYA_STATUS';
      if (filter === 'KELUHAN') return msg.intent === 'KELUHAN';
      return msg.intent === 'OUT_OF_DOMAIN';
    });
  }, [webChatInbox, filter]);

  const selectedMsg: AiInboxMessage | null = useMemo(() => {
    if (filteredMessages.length === 0) return null;
    return filteredMessages.find((m) => m.id === selectedId) ?? filteredMessages[0];
  }, [filteredMessages, selectedId]);

  const isSelectedAiEnabled = selectedMsg ? (selectedMsg.aiEnabled ?? true) : true;
  const hasAdminReplied = Boolean(selectedMsg?.messages?.some((m) => m.sender === 'admin'));

  const activeReply = selectedMsg
    ? customReplies[selectedMsg.id] ?? (hasAdminReplied ? '' : selectedMsg.suggestedReply)
    : '';

  // Tandai sudah dibaca oleh admin saat percakapan dipilih
  useEffect(() => {
    if (selectedMsg && (selectedMsg.unreadByAdmin ?? 0) > 0) {
      void markAdminInboxRead(selectedMsg.id);
    }
  }, [selectedMsg, markAdminInboxRead]);

  // Fokus ke bagian atas daftar chat terbaru saat halaman dibuka (terutama di mobile)
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);

  // Auto-scroll internal kotak riwayat percakapan tanpa menggeser viewport halaman
  useEffect(() => {
    const container = timelineContainerRef.current;
    if (container && selectedMsg?.messages && selectedMsg.messages.length > 0) {
      container.scrollTop = container.scrollHeight;
    }
  }, [selectedMsg?.id, selectedMsg?.messages?.length]);

  const handleMoveToPickupQueue = async (msg: AiInboxMessage): Promise<void> => {
    if (isMovingToPickup) return;
    const locationType = /pos|wisma/i.test(msg.rawText) ? 'POS_WISMA_SANI' : 'RUMAH';
    const { detectedSatuan, aiTags } = parsePickupNoteLocally(msg.rawText, locationType);

    setIsMovingToPickup(true);
    try {
      const created = await addPickupQueueItem({
        customer_name: msg.customerName,
        customer_phone: msg.customerPhone || '',
        location_type: locationType,
        pickup_location:
          msg.extractedDraft?.pickupAddress ||
          (locationType === 'POS_WISMA_SANI' ? 'Pos Wisma Sani' : 'Alamat dari Chat Pelanggan'),
        bag_type: 'LAINNYA',
        bag_label: 'Dari Chat Pelanggan',
        checklist: [],
        total_pieces: 0,
        detected_satuan: detectedSatuan,
        note: msg.extractedDraft?.notes || msg.rawText,
        ai_tags: aiTags,
        source: 'WEB_CHAT',
      });

      await updateAiInboxStatus(msg.id, 'MASUK_ANTREAN');
      pushToast(
        'success',
        `Masuk ke Antrean Pick-Up (#${created.orderCode})`,
        `${msg.customerName} masuk antrean menunggu jemput.`
      );
      navigate('/antrean-pickup');
    } catch {
      pushToast('error', 'Gagal memindahkan ke antrean', 'Periksa koneksi internet lalu coba lagi.');
    } finally {
      setIsMovingToPickup(false);
    }
  };

  const handleCopyReply = async (): Promise<void> => {
    if (!activeReply) return;
    try {
      await navigator.clipboard.writeText(activeReply);
      pushToast('success', 'Balasan disalin', 'Balasan siap dikirim ke pelanggan.');
    } catch {
      pushToast('error', 'Gagal menyalin', 'Clipboard tidak diizinkan browser.');
    }
  };

  const handleToggleAi = async (): Promise<void> => {
    if (!selectedMsg) return;
    const nextEnabled = !isSelectedAiEnabled;
    try {
      await toggleChatAi(selectedMsg.id, nextEnabled);
      pushToast(
        'info',
        nextEnabled ? 'Asisten AI diaktifkan' : 'Asisten AI dimatikan',
        nextEnabled
          ? `Pesan berikutnya dari ${selectedMsg.customerName} akan dijawab AI terlebih dahulu.`
          : `Chat ${selectedMsg.customerName} kini ditangani manual tanpa balasan otomatis AI.`
      );
    } catch {
      // Toast error sudah ditangani AppContext
    }
  };

  const handleSendAdminLiveReply = async (): Promise<void> => {
    if (!selectedMsg || isSendingReply) return;
    const trimmed = activeReply.trim();
    if (!trimmed) {
      pushToast('error', 'Balasan kosong', 'Tulis balasan untuk pelanggan terlebih dahulu.');
      return;
    }

    setIsSendingReply(true);
    try {
      const ok = await sendAdminReplyToChat(selectedMsg.id, trimmed);
      if (!ok) return;
      setCustomReplies((prev) => ({ ...prev, [selectedMsg.id]: '' }));
      pushToast(
        'success',
        `Balasan terkirim ke ${selectedMsg.customerName}`,
        'Pesan tampil di chat pelanggan dan Asisten AI otomatis dimatikan.'
      );
    } finally {
      setIsSendingReply(false);
    }
  };

  return (
    <AppShell
      pageTitle="Chat Pelanggan"
      pageSubtitle={dateInfo.headerDate}
      headerRight={
        <Button variant="primary" size="md" onClick={() => setQrOpen(true)}>
          <QrCode className="w-4 h-4" />
          <span>Bagikan Link / QR Form Pick-Up</span>
        </Button>
      }
      mobileHeaderRight={
        <button
          type="button"
          onClick={() => setQrOpen(true)}
          aria-label="Bagikan Link atau QR Form Pick-Up"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition-colors duration-150 ease-out hover:bg-brand-700"
        >
          <QrCode className="size-5" />
        </button>
      }
    >
      {/* Filter Pills */}
      <div className="-mx-4 mb-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0 lg:pb-0">
        {(
          [
            { key: 'ALL', label: `Semua (${filterCounts.ALL})` },
            { key: 'PEMESANAN', label: `Pemesanan (${filterCounts.PEMESANAN})` },
            { key: 'TANYA_LAYANAN', label: `Tanya Layanan (${filterCounts.TANYA_LAYANAN})` },
            { key: 'KELUHAN', label: `Keluhan (${filterCounts.KELUHAN})` },
            { key: 'LAINNYA', label: `Lainnya (${filterCounts.LAINNYA})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={cn(
              'h-9 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-[13px] tabular-nums transition-colors',
              filter === tab.key
                ? 'bg-brand-600 border-brand-600 text-white font-semibold'
                : 'bg-white border-slate-300 text-slate-600 font-medium hover:bg-slate-50'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_440px] gap-5 lg:gap-6 items-start">
        {/* Kolom Kiri: Daftar Chat Pelanggan Web */}
        <section
          aria-label="Kotak masuk Chat Pelanggan"
          className="flex flex-col gap-3 min-w-0"
        >
          {filteredMessages.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center flex flex-col items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-brand-50 text-brand-600 flex items-center justify-center">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-md">
                <p className="text-sm font-semibold text-slate-900">
                  {webChatInbox.length === 0
                    ? 'Kotak masuk Chat Pelanggan masih kosong'
                    : 'Belum ada percakapan pada kategori ini'}
                </p>
                <p className="text-xs text-slate-500 leading-[18px]">
                  Chat pelanggan yang dikirim dari asisten web di halaman utama (`/`) akan
                  otomatis masuk dan muncul di sini.
                </p>
              </div>
            </div>
          ) : (
            filteredMessages.map((msg) => {
              const isSelected = selectedMsg?.id === msg.id;
              const intentMeta = INTENT_BADGES[msg.intent];
              const statusMeta = STATUS_LABELS[msg.status];
              const unread = msg.unreadByAdmin ?? 0;
              const isAiOff = msg.aiEnabled === false;

              return (
                <article
                  key={msg.id}
                  onClick={() => {
                    setSelectedId(msg.id);
                    if (unread > 0) markAdminInboxRead(msg.id);
                  }}
                  className={cn(
                    'min-w-0 overflow-hidden bg-white rounded-xl p-4 flex flex-col gap-2.5 cursor-pointer transition-all',
                    isSelected
                      ? 'border-2 border-brand-600 shadow-xs'
                      : unread > 0
                      ? 'border border-brand-300 bg-brand-50/20 hover:border-brand-400'
                      : 'border border-slate-200 hover:border-slate-300'
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-brand-100 text-brand-800 flex items-center justify-center text-xs font-bold shrink-0">
                      {msg.initials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-sm font-semibold text-slate-900 truncate">
                          {msg.customerName}
                        </h3>
                        {unread > 0 && (
                          <span className="inline-flex shrink-0 whitespace-nowrap items-center px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold tabular-nums">
                            {unread} baru
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 tabular-nums truncate">
                        {msg.dateTimeLabel || msg.timeLabel}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <Badge variant={intentMeta.variant}>{intentMeta.label}</Badge>
                    {msg.status !== 'DITOLAK_SOPAN' &&
                      !(msg.status === 'ESKALASI_OWNER' && msg.ownerNotified) && (
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                      )}
                    {isAiOff && <Badge variant="neutral">AI Mati</Badge>}
                    {msg.ownerNotified && (
                      <Badge variant="info">Owner Sudah Dihubungi</Badge>
                    )}
                    {msg.isFallback && <Badge variant="warning">Fallback Lokal</Badge>}
                    {msg.extractedDraft?.needsManualReview && (
                      <Badge variant="danger">Perlu Dicek</Badge>
                    )}
                  </div>

                  <p className="text-sm text-slate-700 leading-[21px] break-words [overflow-wrap:anywhere]">
                    “{msg.rawText}”
                  </p>
                </article>
              );
            })
          )}
        </section>

        {/* Kolom Kanan: Panel Percakapan & Balasan */}
        <aside className="min-w-0 overflow-hidden bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col gap-4 lg:sticky lg:top-[96px]">
          {!selectedMsg ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Pilih pesan pelanggan untuk melihat riwayat chat dan membalasnya.
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">Web Chat Pelanggan</p>
                  <h2 className="text-base font-semibold text-slate-900 break-words">
                    {selectedMsg.customerName}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isSelectedAiEnabled}
                    aria-label={isSelectedAiEnabled ? 'Matikan Asisten AI' : 'Aktifkan Asisten AI'}
                    onClick={handleToggleAi}
                    className={cn(
                      'inline-flex h-9 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors active:scale-[0.98]',
                      isSelectedAiEnabled
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                    )}
                  >
                    <Bot className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>Asisten AI</span>
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide',
                        isSelectedAiEnabled
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-400 text-white'
                      )}
                    >
                      {isSelectedAiEnabled ? 'Aktif' : 'Mati'}
                    </span>
                  </button>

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
                    <Badge variant="danger">Perlu Dicek</Badge>
                  )}
                </div>
              </div>

              {/* Timeline Percakapan 2-Arah atau Pesan Tunggal */}
              {selectedMsg.messages && selectedMsg.messages.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  <p className="text-xs font-semibold text-slate-500">
                    Riwayat Percakapan ({selectedMsg.messages.length} pesan)
                  </p>
                  <div
                    ref={timelineContainerRef}
                    className="max-h-[240px] overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-col gap-2"
                  >
                    {selectedMsg.messages.map((entry) => {
                      const isAdminMsg = entry.sender === 'admin';
                      const isOwnerMsg = isAdminMsg && entry.senderRole === 'OWNER';
                      const isBotMsg = entry.sender === 'bot';
                      return (
                        <div
                          key={entry.id}
                          className={cn(
                            'flex flex-col max-w-[88%] rounded-xl px-3 py-2 text-xs leading-[18px]',
                            isOwnerMsg
                              ? 'self-end bg-amber-600 text-white rounded-br-[4px]'
                              : isAdminMsg
                              ? 'self-end bg-brand-600 text-white rounded-br-[4px]'
                              : isBotMsg
                              ? 'self-start bg-blue-50 border border-blue-200 text-slate-800 rounded-bl-[4px]'
                              : 'self-start bg-white border border-slate-200 text-slate-900 rounded-bl-[4px]'
                          )}
                        >
                          <span
                            className={cn(
                              'text-[10px] font-semibold mb-0.5',
                              isOwnerMsg
                                ? 'text-amber-100'
                                : isAdminMsg
                                ? 'text-blue-100'
                                : isBotMsg
                                ? 'text-brand-700'
                                : 'text-slate-500'
                            )}
                          >
                            {isOwnerMsg
                              ? `Owner (${entry.senderName || 'Pemilik'})`
                              : isAdminMsg
                              ? `Kasir (${entry.senderName || 'Kasir'})`
                              : isBotMsg
                              ? 'Asisten AI'
                              : entry.senderName || selectedMsg.customerName}{' '}
                            · {entry.dateTimeLabel || entry.timeLabel}
                          </span>
                          <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                            {entry.text}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="bg-slate-50 rounded-lg px-3.5 py-2.5">
                  <p className="text-xs font-semibold text-slate-500 mb-1">Pesan Pelanggan</p>
                  <p className="text-sm text-slate-900 leading-[21px] break-words [overflow-wrap:anywhere]">
                    {selectedMsg.rawText}
                  </p>
                </div>
              )}

              {/* Composer Balasan */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="ai-reply-textarea"
                    className="text-[13px] font-semibold text-slate-600"
                  >
                    Balas Langsung ke Chat Pelanggan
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
                  placeholder="Ketik balasan untuk pelanggan... (Ctrl+Enter untuk kirim)"
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void handleSendAdminLiveReply();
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

              {/* Aksi utama */}
              <div className="flex flex-col gap-2">
                <Button
                  variant="primary"
                  size="lg"
                  disabled={isSendingReply}
                  onClick={() => void handleSendAdminLiveReply()}
                  className="w-full"
                >
                  <Send className="w-4 h-4" />
                  <span>{isSendingReply ? 'Mengirim balasan...' : 'Kirim Balasan ke Pelanggan'}</span>
                </Button>

                {selectedMsg.intent === 'PEMESANAN' && selectedMsg.extractedDraft && (
                  <Button
                    variant="secondary"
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
                    <span>Autofill ke Form Kasir POS</span>
                  </Button>
                )}

                {selectedMsg.intent === 'PEMESANAN' &&
                  selectedMsg.status !== 'MASUK_ANTREAN' && (
                    <Button
                      variant="secondary"
                      size="lg"
                      disabled={isMovingToPickup}
                      onClick={() => void handleMoveToPickupQueue(selectedMsg)}
                      className="w-full"
                    >
                      <ArrowRight className="w-4 h-4" />
                      <span>{isMovingToPickup ? 'Memasukkan ke antrean...' : 'Masukkan ke Antrean Pick-Up'}</span>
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

                {selectedMsg.intent === 'KELUHAN' && user.role !== 'OWNER' && (
                  <Button
                    variant={selectedMsg.ownerNotified ? 'secondary' : 'danger'}
                    size="md"
                    disabled={Boolean(selectedMsg.ownerNotified)}
                    onClick={() => {
                      void markOwnerNotified(selectedMsg.id)
                        .then(() => {
                          pushToast(
                            'info',
                            'Laporan ke Owner tercatat',
                            `${OUTLET_OWNER_NAME} ditandai sudah dihubungi untuk menangani keluhan ini.`
                          );
                        })
                        .catch(() => {
                          // Toast error sudah ditangani AppContext
                        });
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
