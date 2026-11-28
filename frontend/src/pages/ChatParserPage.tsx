import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  Check,
  Copy,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  ScanText,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AppShell } from '../components/pos/AppShell';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { cn } from '../lib/utils';
import { useApp } from '../context/AppContext';
import {
  AdditionalService,
  AiIntentType,
  AiParsedDraft,
  ClothingType,
  KiloanWashMode,
  SpeedPackage,
} from '../types/pos';
import {
  formatCompletionEstimate,
  formatIndonesianDateInfo,
  formatRupiah,
  formatWeightId,
  generateDraftOrderCode,
  normalizePhone,
} from '../utils/format';
import {
  DEFAULT_TARIFF_CATALOG,
  getTariffMapForMode,
  getWashModeLabel,
  roundKiloanPrice,
  SATUAN_CATALOG,
} from '../utils/pricing';
import { createOrder, parseWhatsAppChat } from '../services/posApi';

const SAMPLE_WA_CHAT = `[24/11/26 19.42] Rina Wulandari:
Assalamualaikum kak, saya Rina Wulandari. Mau laundry antar jemput ya, cuci setrika reguler kira-kira 6 kg sama bed cover 1.
Tolong dijemput besok pagi jam 9 di Jl. Swadaya Raya No. 12, Duren Sawit (rumah pagar hijau).
Kemeja putih ada noda kopi, tolong dipisah ya kak. Makasih`;

const SERVICE_COMBINATIONS: Array<{
  id: string;
  washMode: KiloanWashMode;
  speedPackage: SpeedPackage;
  label: string;
}> = [
  { id: 'COMPLETE-REGULER', washMode: 'COMPLETE', speedPackage: 'REGULER', label: 'Kiloan · Cuci + Setrika Lengkap · Reguler (Rp7.000/kg)' },
  { id: 'COMPLETE-EXPRESS', washMode: 'COMPLETE', speedPackage: 'EXPRESS', label: 'Kiloan · Cuci + Setrika Lengkap · Express (Rp10.000/kg)' },
  { id: 'COMPLETE-KILAT', washMode: 'COMPLETE', speedPackage: 'KILAT', label: 'Kiloan · Cuci + Setrika Lengkap · Kilat (Rp12.000/kg)' },
  { id: 'WASH_ONLY-REGULER', washMode: 'WASH_ONLY', speedPackage: 'REGULER', label: 'Kiloan · Cuci Saja · Reguler (Rp7.000/kg)' },
  { id: 'WASH_ONLY-EXPRESS', washMode: 'WASH_ONLY', speedPackage: 'EXPRESS', label: 'Kiloan · Cuci Saja · Express (Rp10.000/kg)' },
  { id: 'WASH_ONLY-KILAT', washMode: 'WASH_ONLY', speedPackage: 'KILAT', label: 'Kiloan · Cuci Saja · Kilat (Rp12.000/kg)' },
  { id: 'IRON_ONLY-REGULER', washMode: 'IRON_ONLY', speedPackage: 'REGULER', label: 'Khusus · Setrika Saja · Reguler (Rp6.000/kg)' },
  { id: 'IRON_ONLY-EXPRESS', washMode: 'IRON_ONLY', speedPackage: 'EXPRESS', label: 'Khusus · Setrika Saja · Express (Rp8.000/kg)' },
  { id: 'IRON_ONLY-KILAT', washMode: 'IRON_ONLY', speedPackage: 'KILAT', label: 'Khusus · Setrika Saja · Kilat (Rp10.000/kg)' },
];

const INTENT_LABELS: Record<AiIntentType, string> = {
  PEMESANAN: 'Pemesanan',
  TANYA_STATUS: 'Tanya Status',
  TANYA_TARIF: 'Tanya Tarif',
  KELUHAN: 'Keluhan',
  OUT_OF_DOMAIN: 'Di Luar Topik',
};

const INTENT_DESCRIPTIONS: Record<AiIntentType, string> = {
  PEMESANAN: 'Pelanggan meminta pemesanan atau penjemputan cucian baru.',
  TANYA_STATUS: 'Pelanggan menanyakan progres atau kesiapan pengambilan cucian.',
  TANYA_TARIF: 'Pelanggan menanyakan daftar harga atau estimasi lama pengerjaan.',
  KELUHAN: 'Perhatian: pesan terdeteksi sebagai keluhan/komplain layanan.',
  OUT_OF_DOMAIN: 'Pesan terdeteksi di luar topik operasional JB Laundry (Out-of-Domain).',
};

export function ChatParserPage(): JSX.Element {
  const navigate = useNavigate();
  const { user, orders, addOrder, chatHistory, addChatHistory, pushToast } = useApp();

  const [rawChat, setRawChat] = useState<string>(SAMPLE_WA_CHAT);
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [isSavingOrder, setIsSavingOrder] = useState<boolean>(false);
  const [showSatuanPicker, setShowSatuanPicker] = useState<boolean>(false);

  const [draft, setDraft] = useState<AiParsedDraft>({
    intent: 'PEMESANAN',
    confidence: 96,
    isFallback: false,
    elapsedSeconds: 1.2,
    customerName: 'Rina Wulandari',
    customerNameConf: 98,
    customerPhone: '0812-0000-0002',
    pickupAddress: 'Jl. Swadaya Raya No. 12, Duren Sawit — rumah pagar hijau',
    pickupAddressConf: 91,
    clothingType: 'BIASA_SATUAN',
    washMode: 'COMPLETE',
    speedPackage: 'REGULER',
    hasTreatment: false,
    serviceName: 'Biasa, Satuan - Reguler',
    serviceConf: 94,
    estimatedWeightKg: 6,
    satuanItems: [{ itemId: 'bed-cover', name: 'Bed Cover', price: 45000, quantity: 1 }],
    satuanConf: 93,
    pickupScheduleLabel: 'Rabu, 25 Nov 2026 · 09.00',
    pickupScheduleHint: 'besok jam 9',
    notes: 'Kemeja putih ada noda kopi, pisahkan dari cucian lain.',
    notesConf: 88,
    needsManualReview: true,
  });

  const now = useMemo(() => new Date(), []);
  const dateInfo = useMemo(() => formatIndonesianDateInfo(now), [now]);

  const activeTariff = getTariffMapForMode(DEFAULT_TARIFF_CATALOG, draft.washMode)[draft.speedPackage];
  const rawKiloan = Math.round(draft.estimatedWeightKg * activeTariff.pricePerKg);
  const kiloanRounded = roundKiloanPrice(
    draft.estimatedWeightKg,
    activeTariff.pricePerKg,
    DEFAULT_TARIFF_CATALOG.rounding
  );
  const treatmentFee =
    draft.washMode !== 'IRON_ONLY' && draft.hasTreatment ? DEFAULT_TARIFF_CATALOG.treatmentFee : 0;
  const satuanSubtotal = draft.satuanItems.reduce((sum, s) => sum + s.price * s.quantity, 0);
  const estimatedTotal = kiloanRounded + treatmentFee + satuanSubtotal;

  const handleRunAiParser = async (): Promise<void> => {
    if (!rawChat.trim() || rawChat.trim().length < 3) {
      pushToast('error', 'Chat masih kosong', 'Tempel pesan WhatsApp pelanggan terlebih dahulu.');
      return;
    }
    setIsParsing(true);
    const parsed = await parseWhatsAppChat(rawChat);
    setDraft(parsed);
    setIsParsing(false);

    addChatHistory({
      id: `chat-${Date.now()}`,
      initials: (parsed.customerName || 'WA')
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join(''),
      customerName: parsed.customerName || 'Pelanggan WA',
      customerPhone: parsed.customerPhone,
      intent: parsed.intent,
      timeLabel: dateInfo.timeWib.replace(' WIB', ''),
      rawText: rawChat,
    });

    pushToast(
      'success',
      `Ekstraksi selesai (${parsed.elapsedSeconds} dtk)`,
      `Intensi: ${INTENT_LABELS[parsed.intent]} (${parsed.confidence}%)`
    );
  };

  const handleClearChat = (): void => {
    setRawChat('');
    setDraft((prev) => ({
      ...prev,
      customerName: '',
      customerPhone: '',
      pickupAddress: '',
      estimatedWeightKg: 0,
      hasTreatment: false,
      satuanItems: [],
      notes: '',
      needsManualReview: true,
    }));
  };

  const handleManualMode = (): void => {
    setDraft((prev) => ({
      ...prev,
      isFallback: true,
      customerName: '',
      customerPhone: '',
      pickupAddress: '',
      estimatedWeightKg: 1,
      hasTreatment: false,
      satuanItems: [],
      notes: '',
      needsManualReview: true,
    }));
    pushToast('info', 'Mode input manual aktif', 'Silakan lengkapi data pesanan di panel kanan.');
  };

  /**
   * Format balasan konfirmasi mengikuti gaya & zero-emoji policy ai-service (CS042-56).
   */
  const handleCopyConfirmationReply = async (): Promise<void> => {
    const satuanDesc =
      draft.satuanItems.length > 0
        ? ` + ${draft.satuanItems.map((i) => `${i.name} x${i.quantity}`).join(', ')}`
        : '';
    const treatmentDesc = treatmentFee > 0 ? ' + Treatment Noda' : '';

    const reply =
      `Halo Kak ${draft.customerName || 'Pelanggan'}! Terima kasih sudah menghubungi JB Laundry.\n\n` +
      `Berikut estimasi pesanan antar-jemput Kakak:\n` +
      `- Jadwal Jemput: ${draft.pickupScheduleLabel} (${draft.pickupAddress || 'sesuai alamat'})\n` +
      `- Layanan: ${getWashModeLabel(draft.washMode)} - ${activeTariff.label} (${formatWeightId(draft.estimatedWeightKg)} kg${treatmentDesc}${satuanDesc})\n` +
      `- Estimasi Total Sementara: ${formatRupiah(estimatedTotal)} (final setelah ditimbang di outlet)\n\n` +
      `Jika ada perubahan jadwal penjemputan, silakan balas pesan ini ya Kak. Terima kasih!`;

    try {
      await navigator.clipboard.writeText(reply);
      pushToast('success', 'Balasan konfirmasi disalin', 'Bebas emoji & siap dikirim ke WhatsApp.');
    } catch {
      pushToast('error', 'Gagal menyalin', 'Clipboard tidak diizinkan browser.');
    }
  };

  const handleSaveOrder = async (): Promise<void> => {
    if (!draft.customerName.trim() || !draft.customerPhone.trim()) {
      pushToast('error', 'Data belum lengkap', 'Nama pelanggan dan nomor WhatsApp wajib diisi.');
      return;
    }

    setIsSavingOrder(true);
    const est = formatCompletionEstimate(now, activeTariff.durationHours);
    const fallbackCode = generateDraftOrderCode(orders.length + 1, now);
    const fallbackId = fallbackCode;

    let savedId = fallbackId;
    let savedCode = fallbackCode;
    let savedTotal = estimatedTotal;

    const clothingType: ClothingType =
      draft.estimatedWeightKg > 0 && draft.satuanItems.length > 0
        ? 'BIASA_SATUAN'
        : draft.estimatedWeightKg > 0
        ? 'BIASA'
        : 'SATUAN';

    const laundryType = draft.washMode === 'IRON_ONLY' ? 'KHUSUS' : draft.speedPackage;

    let additionalService: AdditionalService = 'TIDAK_ADA';
    if (draft.washMode === 'IRON_ONLY') {
      additionalService =
        draft.speedPackage === 'EXPRESS'
          ? 'SETRIKA_EXPRESS'
          : draft.speedPackage === 'KILAT'
          ? 'SETRIKA_KILAT'
          : 'SETRIKA';
    } else if (draft.hasTreatment) {
      additionalService = 'TREATMENT';
    } else if (draft.washMode === 'WASH_ONLY') {
      additionalService = 'LAINNYA';
    }

    try {
      const res = await createOrder({
        customer_name: draft.customerName.trim(),
        customer_phone: normalizePhone(draft.customerPhone),
        pickup_address: draft.pickupAddress.trim() || null,
        order_source: 'WHATSAPP',
        clothing_type: clothingType,
        laundry_type: laundryType,
        additional_service: additionalService,
        weight_kg: clothingType === 'SATUAN' ? 0 : draft.estimatedWeightKg,
        satuan_price: satuanSubtotal,
        notes: draft.notes.trim() || null,
        raw_whatsapp_text: rawChat.trim() || null,
        ai_intent_result: draft.intent,
        ai_extracted_metadata: {
          confidence: draft.confidence / 100,
          needs_manual_review: draft.needsManualReview,
          clothing_type: clothingType,
          laundry_type: laundryType,
          additional_service: additionalService,
        },
      });
      savedId = res.data.id;
      savedCode = res.data.order_code;
      savedTotal = res.data.total_price;
    } catch {
      // Tetap simpan ke daftar pesanan lokal agar alur kerja staf berjalan
    }

    const satuanSummary = draft.satuanItems.map((i) => `${i.name} ×${i.quantity}`).join(', ');
    addOrder({
      id: savedId,
      orderCode: savedCode,
      customerName: draft.customerName.trim(),
      customerPhone: normalizePhone(draft.customerPhone),
      pickupAddress: draft.pickupAddress.trim() || null,
      orderSource: 'WHATSAPP',
      serviceSummary: `${activeTariff.label} · ± ${formatWeightId(draft.estimatedWeightKg)} kg${
        treatmentFee > 0 ? ' + Treatment' : ''
      }${satuanSummary ? ` + ${satuanSummary}` : ''}`,
      serviceTab: clothingType === 'SATUAN' ? 'SATUAN' : 'KILOAN',
      washModeLabel: getWashModeLabel(draft.washMode),
      packageLabel: `${activeTariff.label} (${activeTariff.durationLabel})`,
      weightKg: draft.estimatedWeightKg,
      pricePerKg: activeTariff.pricePerKg,
      rawKiloanPrice: rawKiloan,
      additionalFee: treatmentFee,
      selectedSatuan: draft.satuanItems.map((s) => ({
        item: { id: s.itemId, name: s.name, price: s.price },
        quantity: s.quantity,
        subtotal: s.price * s.quantity,
      })),
      subtotalRaw: rawKiloan + treatmentFee + satuanSubtotal,
      roundingDelta: savedTotal - (rawKiloan + treatmentFee + satuanSubtotal),
      totalPrice: savedTotal,
      paymentStatus: 'UNPAID',
      paymentMethod: null,
      cashReceived: 0,
      changeAmount: 0,
      status: 'RECEIVED',
      createdAtLabel: `${dateInfo.shortDate} · ${dateInfo.timeWib.replace(' WIB', '')}`,
      estimateDateLabel: est.dateLabel,
      estimateTimeLabel: est.timeLabel,
      estimateShortLabel: est.dateLabel.split(', ')[1] || est.dateLabel,
      cashierName: user.name,
      notes: draft.notes.trim(),
    });

    setIsSavingOrder(false);
    pushToast(
      'success',
      `Pesanan #${savedCode} disimpan`,
      'Pesanan antar-jemput WhatsApp berhasil masuk ke Daftar Pesanan.'
    );
    navigate('/pesanan');
  };

  const selectedServiceId = `${draft.washMode}-${draft.speedPackage}`;

  return (
    <AppShell
      pageTitle="Chat Parser WhatsApp"
      pageSubtitle={`Pesanan antar-jemput dari chat pelanggan · ${dateInfo.headerDate}`}
      headerRight={
        <Button variant="secondary" size="sm" onClick={handleManualMode}>
          <Pencil className="w-4 h-4 text-slate-600" />
          <span>Isi manual tanpa AI</span>
        </Button>
      }
      mobileHeaderRight={
        <Button variant="secondary" size="sm" onClick={handleManualMode} className="px-2.5">
          <Pencil className="w-3.5 h-3.5" />
          <span className="text-xs">Manual</span>
        </Button>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Kolom Kiri */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 lg:p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-base font-semibold text-slate-900">1. Tempel chat pelanggan</h2>
            <Badge variant={isParsing ? 'info' : 'success'}>
              {isParsing ? 'Memproses AI...' : `Selesai dalam ${draft.elapsedSeconds} detik`}
            </Badge>
          </div>

          <textarea
            value={rawChat}
            onChange={(e) => setRawChat(e.target.value)}
            maxLength={2000}
            rows={8}
            placeholder="Tempel salinan chat WhatsApp dari pelanggan di sini..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 leading-6 focus:outline-none focus:border-brand-600 focus:ring-[3px] focus:ring-brand-100 resize-y"
          />

          <div className="flex items-center justify-between text-xs text-slate-500 -mt-2">
            <span className="tabular-nums">{rawChat.length} / 2.000 karakter</span>
            <span>Salin dari WhatsApp, lalu tempel di sini</span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <Button
              variant="primary"
              size="md"
              disabled={isParsing}
              onClick={handleRunAiParser}
              className="flex-1 min-w-[180px]"
            >
              {isParsing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memproses Chat...</span>
                </>
              ) : (
                <>
                  <ScanText className="w-4 h-4" />
                  <span>Proses dengan AI</span>
                </>
              )}
            </Button>

            <Button
              variant="secondary"
              size="md"
              onClick={handleClearChat}
              className="text-rose-700 border-rose-200 hover:bg-rose-50"
            >
              <Trash2 className="w-4 h-4" />
              <span>Hapus Chat</span>
            </Button>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs leading-[18px]">
              <p className="font-semibold text-amber-900">AI lambat atau tidak tersambung?</p>
              <p className="text-amber-800 mt-0.5">
                Setelah 2 detik tanpa jawaban, form di kanan langsung bisa diisi manual. Teks chat tetap tersimpan.
              </p>
            </div>
          </div>

          <div className="pt-1 flex flex-col gap-2">
            <h3 className="text-[13px] font-semibold text-slate-700">Riwayat hari ini</h3>
            <div className="flex flex-col gap-2">
              {chatHistory.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setRawChat(item.rawText);
                    pushToast(
                      'info',
                      `Chat ${item.customerName} dimuat`,
                      'Klik "Proses dengan AI" untuk mengekstrak ulang.'
                    );
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2.5 flex items-center gap-3 text-left transition-colors"
                >
                  <div className="w-8 h-8 rounded-full bg-brand-100 text-brand-800 flex items-center justify-center text-xs font-bold shrink-0">
                    {item.initials}
                  </div>
                  <span className="flex-1 text-sm font-semibold text-slate-900 truncate">
                    {item.customerName}
                  </span>
                  <Badge
                    variant={
                      item.intent === 'PEMESANAN'
                        ? 'info'
                        : item.intent === 'KELUHAN'
                        ? 'danger'
                        : 'neutral'
                    }
                  >
                    {INTENT_LABELS[item.intent]}
                  </Badge>
                  <span className="text-xs text-slate-500 tabular-nums">{item.timeLabel}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Kolom Kanan */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 lg:p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-base font-semibold text-slate-900">2. Periksa hasil AI</h2>
            <span className="text-xs text-slate-500">Klasifikasi 5 intensi &amp; ekstraksi 3-dimensi</span>
          </div>

          {isParsing ? (
            <div className="space-y-4 py-2" aria-busy="true">
              <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
              <div className="grid grid-cols-2 gap-3">
                <div className="h-11 rounded-lg bg-slate-100 animate-pulse" />
                <div className="h-11 rounded-lg bg-slate-100 animate-pulse" />
              </div>
              <div className="h-11 rounded-lg bg-slate-100 animate-pulse" />
              <div className="h-11 rounded-lg bg-slate-100 animate-pulse" />
              <div className="h-24 rounded-lg bg-slate-100 animate-pulse" />
            </div>
          ) : (
            <>
              {/* Banner Intensi (5 Kelas Model ai-service) */}
              <div
                className={cn(
                  'rounded-xl border px-4 py-3 flex items-center gap-3',
                  draft.intent === 'KELUHAN'
                    ? 'bg-rose-50 border-rose-200'
                    : 'bg-sky-50 border-sky-200'
                )}
              >
                <ScanText
                  className={cn(
                    'w-5 h-5 shrink-0',
                    draft.intent === 'KELUHAN' ? 'text-rose-700' : 'text-brand-600'
                  )}
                />
                <div className="min-w-0">
                  <p
                    className={cn(
                      'text-sm font-bold',
                      draft.intent === 'KELUHAN' ? 'text-rose-900' : 'text-sky-900'
                    )}
                  >
                    Intensi: {INTENT_LABELS[draft.intent]} • {draft.confidence}%
                  </p>
                  <p
                    className={cn(
                      'text-xs',
                      draft.intent === 'KELUHAN' ? 'text-rose-700' : 'text-sky-700'
                    )}
                  >
                    {INTENT_DESCRIPTIONS[draft.intent]}
                  </p>
                </div>
              </div>

              {/* Guardrail needs_manual_review dari ai-service (CS042-16) */}
              {draft.needsManualReview && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-amber-900">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>Perlu verifikasi manual staf:</strong> pesanan mencakup item satuan,
                    data estimasi, atau intensi selain pemesanan langsung.
                  </span>
                </div>
              )}

              {/* Intensi lain yang dikenali (selaras IntentEnum ai-service) */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-slate-500">5 kelas intensi:</span>
                {(
                  ['PEMESANAN', 'TANYA_STATUS', 'TANYA_TARIF', 'KELUHAN', 'OUT_OF_DOMAIN'] as AiIntentType[]
                ).map((intentCode) => (
                  <button
                    key={intentCode}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, intent: intentCode }))}
                    className={cn(
                      'h-6 px-2.5 rounded-full text-xs font-semibold transition-all',
                      intentCode === 'KELUHAN'
                        ? draft.intent === intentCode
                          ? 'bg-rose-600 text-white'
                          : 'bg-rose-100 text-rose-700'
                        : draft.intent === intentCode
                        ? 'bg-brand-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    )}
                  >
                    {INTENT_LABELS[intentCode]}
                  </button>
                ))}
              </div>

              {/* Nama & WhatsApp */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[13px] font-semibold text-slate-600">Nama pelanggan</label>
                    <Badge variant="info">AI · {draft.customerNameConf}%</Badge>
                  </div>
                  <Input
                    value={draft.customerName}
                    onChange={(e) => setDraft((p) => ({ ...p, customerName: e.target.value }))}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[13px] font-semibold text-slate-600">No. WhatsApp</label>
                    <Badge variant="info">Dari pengirim</Badge>
                  </div>
                  <Input
                    value={draft.customerPhone}
                    onChange={(e) => setDraft((p) => ({ ...p, customerPhone: e.target.value }))}
                  />
                </div>
              </div>

              {/* Alamat penjemputan */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[13px] font-semibold text-slate-600">
                    Alamat penjemputan
                  </label>
                  <Badge variant="info">AI · {draft.pickupAddressConf}%</Badge>
                </div>
                <Input
                  value={draft.pickupAddress}
                  onChange={(e) => setDraft((p) => ({ ...p, pickupAddress: e.target.value }))}
                  leadingIcon={<MapPin className="w-4 h-4 text-brand-600" />}
                />
              </div>

              {/* Jenis layanan 3-dimensi & Berat */}
              <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_165px] gap-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[13px] font-semibold text-slate-600">
                      Jenis layanan &amp; paket
                    </label>
                    <Badge variant="info">AI · {draft.serviceConf}%</Badge>
                  </div>
                  <select
                    value={selectedServiceId}
                    onChange={(e) => {
                      const found = SERVICE_COMBINATIONS.find((c) => c.id === e.target.value);
                      if (found) {
                        setDraft((p) => ({
                          ...p,
                          washMode: found.washMode,
                          speedPackage: found.speedPackage,
                          hasTreatment: found.washMode === 'IRON_ONLY' ? false : p.hasTreatment,
                        }));
                      }
                    }}
                    className="w-full h-11 rounded-lg border border-slate-300 bg-sky-50/40 px-3 text-sm text-slate-900 focus:outline-none focus:border-brand-600 focus:ring-[3px] focus:ring-brand-100"
                  >
                    {SERVICE_COMBINATIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[13px] font-semibold text-slate-600">
                      Berat (perkiraan)
                    </label>
                    <Badge variant="info">± dari chat</Badge>
                  </div>
                  <Input
                    type="number"
                    min={0}
                    step={0.1}
                    value={draft.estimatedWeightKg}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        estimatedWeightKg: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    trailingAddon="kg"
                    className="tabular-nums"
                  />
                </div>
              </div>

              {/* Toggle Treatment Noda (+Rp10.000) */}
              {draft.washMode !== 'IRON_ONLY' && (
                <label className="rounded-lg border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50">
                  <span className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={draft.hasTreatment}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, hasTreatment: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-brand-600" />
                      <span>Tambahkan Treatment Noda / Khusus</span>
                    </span>
                  </span>
                  <span className="text-xs font-semibold text-brand-600 tabular-nums">
                    +{formatRupiah(DEFAULT_TARIFF_CATALOG.treatmentFee)}
                  </span>
                </label>
              )}

              {/* Item Satuan & Tanggal jemput */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[13px] font-semibold text-slate-600">Item satuan</span>
                    <Badge variant="info">AI · {draft.satuanConf}%</Badge>
                  </div>
                  <div className="min-h-[44px] rounded-lg border border-slate-300 bg-sky-50/40 px-2.5 py-1.5 flex items-center gap-1.5 flex-wrap">
                    {draft.satuanItems.map((s) => (
                      <span
                        key={s.itemId}
                        className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-white border border-slate-300 text-xs font-semibold text-slate-800"
                      >
                        <span>
                          {s.name} × {s.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              satuanItems: p.satuanItems.filter((x) => x.itemId !== s.itemId),
                            }))
                          }
                          aria-label={`Hapus ${s.name}`}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}

                    <button
                      type="button"
                      onClick={() => setShowSatuanPicker((p) => !p)}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Tambah</span>
                    </button>
                  </div>

                  {showSatuanPicker && (
                    <div className="mt-2 p-2 rounded-lg border border-slate-200 bg-white shadow-sm flex flex-wrap gap-1.5">
                      {SATUAN_CATALOG.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setDraft((p) => {
                              const existing = p.satuanItems.find((x) => x.itemId === item.id);
                              if (existing) {
                                return {
                                  ...p,
                                  satuanItems: p.satuanItems.map((x) =>
                                    x.itemId === item.id ? { ...x, quantity: x.quantity + 1 } : x
                                  ),
                                };
                              }
                              return {
                                ...p,
                                satuanItems: [
                                  ...p.satuanItems,
                                  { itemId: item.id, name: item.name, price: item.price, quantity: 1 },
                                ],
                              };
                            });
                            setShowSatuanPicker(false);
                          }}
                          className="text-xs px-2.5 py-1 rounded-md border border-slate-200 hover:border-brand-600 hover:bg-brand-50 text-slate-700"
                        >
                          + {item.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[13px] font-semibold text-slate-600">
                      Tanggal &amp; jam jemput
                    </label>
                    <Badge variant="info">dari &quot;{draft.pickupScheduleHint}&quot;</Badge>
                  </div>
                  <Input
                    value={draft.pickupScheduleLabel}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, pickupScheduleLabel: e.target.value }))
                    }
                    leadingIcon={<Calendar className="w-4 h-4 text-slate-500" />}
                  />
                </div>
              </div>

              {/* Catatan tambahan */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[13px] font-semibold text-slate-600">
                    Catatan tambahan
                  </label>
                  <Badge variant="info">AI · {draft.notesConf}%</Badge>
                </div>
                <Input
                  value={draft.notes}
                  onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
                />
                <p className="text-xs text-slate-500 mt-1.5">
                  Periksa lalu ubah hasil ekstraksi AI di atas bila perlu sebelum disimpan.
                </p>
              </div>

              {/* Ringkasan Estimasi Total */}
              <div className="rounded-xl bg-slate-100 px-4 py-3.5 space-y-1.5">
                {draft.estimatedWeightKg > 0 && (
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>
                      {formatWeightId(draft.estimatedWeightKg)} kg ×{' '}
                      {formatRupiah(activeTariff.pricePerKg)} ({activeTariff.label})
                    </span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {formatRupiah(kiloanRounded)}
                    </span>
                  </div>
                )}

                {treatmentFee > 0 && (
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>Treatment Noda / Khusus</span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {formatRupiah(treatmentFee)}
                    </span>
                  </div>
                )}

                {draft.satuanItems.map((s) => (
                  <div key={s.itemId} className="flex items-center justify-between text-xs text-slate-600">
                    <span>
                      {s.name} × {s.quantity}
                    </span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {formatRupiah(s.price * s.quantity)}
                    </span>
                  </div>
                ))}

                <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">Estimasi total</p>
                    <p className="text-xs text-slate-500">Final setelah ditimbang di outlet</p>
                  </div>
                  <span className="text-2xl font-bold text-slate-900 tabular-nums">
                    {formatRupiah(estimatedTotal)}
                  </span>
                </div>
              </div>

              {/* Aksi */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <Button variant="secondary" size="md" onClick={handleCopyConfirmationReply}>
                  <Copy className="w-4 h-4 text-slate-600" />
                  <span>Salin balasan konfirmasi</span>
                </Button>

                <Button
                  variant="primary"
                  size="md"
                  disabled={isSavingOrder}
                  onClick={handleSaveOrder}
                >
                  {isSavingOrder ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Simpan ke Pesanan</span>
                    </>
                  )}
                </Button>
              </div>
            </>
          )}
        </section>
      </div>
    </AppShell>
  );
}

export default ChatParserPage;
