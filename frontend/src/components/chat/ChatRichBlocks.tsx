import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ClipboardList,
  Database,
  Info,
  MessageCircle,
  Package,
  Search,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  ChatMetaIntent,
  ChatPrefillData,
  ChatPriceRow,
  ChatRichBlock,
} from '../../types/pos';

export function ChatSourceMetaBadge({ intent }: { intent: ChatMetaIntent }): JSX.Element {
  const metaMap: Record<
    ChatMetaIntent,
    { label: string; colorClass: string; Icon: React.ComponentType<{ className?: string }> }
  > = {
    INFO_LAYANAN: {
      label: 'Info layanan · dijawab otomatis dari daftar harga',
      colorClass: 'text-slate-500',
      Icon: Database,
    },
    INFO_FAQ: {
      label: 'Info layanan · dijawab otomatis dari FAQ',
      colorClass: 'text-slate-500',
      Icon: Info,
    },
    PEMESANAN: {
      label: 'Pemesanan · dijawab otomatis',
      colorClass: 'text-slate-500',
      Icon: Package,
    },
    LACAK_STATUS: {
      label: 'Lacak cucian · data live dari kasir',
      colorClass: 'text-slate-500',
      Icon: Search,
    },
    KELUHAN: {
      label: 'Keluhan · diteruskan ke pemilik',
      colorClass: 'text-amber-700',
      Icon: AlertTriangle,
    },
    FALLBACK: {
      label: 'Mode cadangan · dijawab otomatis',
      colorClass: 'text-sky-700',
      Icon: Info,
    },
  };

  const { label, colorClass, Icon } = metaMap[intent];

  return (
    <div className="flex items-center gap-1 py-0.5 pl-0.5">
      <Icon className={cn('w-3 h-3 shrink-0', colorClass)} />
      <span className={cn('text-[11px] leading-[16.5px]', colorClass)}>{label}</span>
    </div>
  );
}

export function ChatPriceTableBlock({
  rows,
  footnote,
}: {
  rows: ChatPriceRow[];
  footnote: string;
}): JSX.Element {
  return (
    <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 flex flex-col gap-1.5 w-full">
      {rows.map((row, idx) => (
        <React.Fragment key={`${row.label}-${idx}`}>
          {row.dividerBefore && <div className="h-px bg-slate-200 w-full my-0.5" />}
          <div
            className={cn(
              'flex items-center justify-between gap-2 text-[13px] leading-[18.85px]',
              row.highlighted
                ? 'bg-brand-50 text-brand-800 font-semibold rounded-[6px] px-1.5 py-1'
                : 'text-slate-900 py-0.5'
            )}
          >
            <span className={row.highlighted ? 'font-semibold' : 'font-normal'}>{row.label}</span>
            <span className="font-bold tabular-nums shrink-0">{row.price}</span>
          </div>
        </React.Fragment>
      ))}
      <p className="text-[11.5px] leading-[16.5px] text-slate-500 pt-0.5">{footnote}</p>
    </div>
  );
}

export function ChatActionCardBlock({
  block,
  onOpenPickup,
}: {
  block: Extract<ChatRichBlock, { kind: 'action_card' }>;
  onOpenPickup: (prefill?: ChatPrefillData) => void;
}): JSX.Element {
  const isWhatsapp = block.variant === 'whatsapp_handoff';
  const isPrefilled = block.variant === 'pickup_prefilled';

  return (
    <div
      className={cn(
        'border rounded-xl p-3 flex flex-col gap-2.5 w-full',
        isWhatsapp
          ? 'bg-green-100 border-green-700'
          : 'bg-brand-50 border-brand-100'
      )}
    >
      <div className="flex items-start gap-2">
        {isWhatsapp ? (
          <MessageCircle className="w-5 h-5 text-green-700 shrink-0 mt-0.5" />
        ) : (
          <ClipboardList className="w-5 h-5 text-brand-600 shrink-0 mt-0.5" />
        )}
        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
          <p className="text-sm font-bold text-slate-900 leading-5">{block.title}</p>
          <p className="text-xs text-slate-600 leading-[17.5px]">{block.description}</p>
        </div>
      </div>

      {isPrefilled && block.prefill && block.prefill.tags.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-[6px] px-2 py-1.5 flex flex-col gap-1.5 w-full">
          <p className="text-[11px] font-medium text-slate-500 leading-4">
            Terisi otomatis dari chat:
          </p>
          <div className="flex flex-wrap gap-1">
            {block.prefill.tags.map((tag, i) => (
              <span
                key={`${tag}-${i}`}
                className="bg-brand-50 text-brand-800 text-[11px] font-medium leading-[15px] px-[7px] py-0.5 rounded-[6px]"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
      )}

      {isWhatsapp ? (
        <a
          href={block.waUrl || '#'}
          target="_blank"
          rel="noopener noreferrer"
          className="h-[42px] w-full rounded-lg bg-green-700 hover:bg-green-800 text-white font-semibold text-[13.5px] flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
        >
          <span>{block.ctaLabel}</span>
          <ArrowRight className="w-4 h-4" />
        </a>
      ) : (
        <button
          type="button"
          onClick={() => onOpenPickup(block.prefill)}
          className="h-[42px] w-full rounded-lg bg-brand-600 hover:bg-brand-800 text-white font-semibold text-[13.5px] flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
        >
          <span>{block.ctaLabel}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function ChatStatusComplaintBlock({
  block,
  onOpenOrder,
}: {
  block: Extract<ChatRichBlock, { kind: 'order_status' } | { kind: 'complaint_ticket' }>;
  onOpenOrder: (orderId: string) => void;
}): JSX.Element {
  if (block.kind === 'complaint_ticket') {
    return (
      <div className="bg-white border border-amber-700 rounded-xl p-3 flex flex-col gap-2 w-full">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-bold text-slate-900 tabular-nums">
            {block.ticketCode}
          </span>
          <span className="bg-amber-100 text-amber-800 text-[11px] font-semibold px-2 py-0.5 rounded-full">
            Diteruskan ke Pemilik
          </span>
        </div>
        <p className="text-[12.5px] text-slate-600 leading-[18px]">{block.summary}</p>
        <p className="text-[11.5px] text-slate-500 leading-[16.5px]">
          Notifikasi sudah masuk ke dasbor Pak Mujahidin.
        </p>
        <a
          href={block.waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="h-[42px] w-full rounded-lg bg-green-700 hover:bg-green-800 text-white font-semibold text-[13.5px] flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
        >
          <span>Hubungi Pemilik via WA</span>
          <ArrowRight className="w-4 h-4" />
        </a>
      </div>
    );
  }

  if (block.variant === 'not_found') {
    return (
      <div className="bg-amber-50 border border-amber-700 rounded-xl p-3 flex flex-col gap-2 w-full">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-[18px] h-[18px] text-amber-700 shrink-0" />
          <span className="text-[13.5px] font-bold text-amber-800">Kode Lacak Tidak Ditemukan</span>
        </div>
        <p className="text-xs text-slate-600 leading-[17.5px]">
          {block.noteText ||
            'Pastikan kode lacak 8 karakter sesuai format (contoh: JBL7K9M2). Demi keamanan privasi, pencarian status publik hanya menggunakan kode lacak.'}
        </p>
        <a
          href={block.waUrl || '#'}
          target="_blank"
          rel="noopener noreferrer"
          className="h-[42px] w-full rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-900 font-semibold text-[13.5px] flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
        >
          <span>Tanya Admin via WA</span>
          <ArrowRight className="w-4 h-4" />
        </a>
      </div>
    );
  }

  const isReady = block.variant === 'ready';
  const isCancelled = block.variant === 'cancelled';

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col gap-2 w-full">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          {block.trackingCode ? (
            <>
              <span className="text-[13px] font-mono font-bold text-brand-700 block">
                {block.trackingCode}
              </span>
              {block.orderCode && (
                <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                  No. Nota {block.orderCode}
                </span>
              )}
            </>
          ) : (
            <span className="text-[13px] font-bold text-slate-900 tabular-nums">
              {block.orderCode}
            </span>
          )}
        </div>
        <span
          className={cn(
            'text-[11px] font-semibold px-2 py-0.5 rounded-full',
            isCancelled
              ? 'bg-rose-100 text-rose-700'
              : isReady
              ? 'bg-green-100 text-green-700'
              : 'bg-sky-100 text-sky-700'
          )}
        >
          {block.statusLabel}
        </span>
      </div>

      <div className="h-px bg-slate-200 w-full" />

      <div className="flex flex-col gap-1 text-xs leading-[17.5px]">
        {block.serviceText && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">Info</span>
            <span className="font-semibold text-slate-900 text-right">{block.serviceText}</span>
          </div>
        )}
        {block.timeText && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">{block.timeLabelKey || 'Estimasi'}</span>
            <span className="font-semibold text-slate-900 tabular-nums text-right">
              {block.timeText}
            </span>
          </div>
        )}
        {block.paymentText && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">{block.paymentLabelKey || 'Pembayaran'}</span>
            <span className="font-semibold text-slate-900 tabular-nums text-right">
              {block.paymentText}
            </span>
          </div>
        )}
      </div>

      {block.noteText && (
        <p className="text-[11px] text-slate-500 leading-[16px] pt-0.5">{block.noteText}</p>
      )}

      {block.orderId && (
        <button
          type="button"
          onClick={() => onOpenOrder(block.orderId!)}
          className={cn(
            'h-[42px] w-full rounded-lg font-semibold text-[13.5px] flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]',
            isReady
              ? 'bg-brand-600 hover:bg-brand-800 text-white'
              : 'bg-white border border-slate-300 hover:bg-slate-50 text-slate-900'
          )}
        >
          <span>Lihat Nota Digital</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
