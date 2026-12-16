import React from 'react';
import { ChatPrefillData, ChatWidgetMessage } from '../../types/pos';
import {
  ChatActionCardBlock,
  ChatPriceTableBlock,
  ChatStatusComplaintBlock,
} from './ChatRichBlocks';

export interface ChatMessageBubbleProps {
  message: ChatWidgetMessage;
  onOpenPickup: (prefill?: ChatPrefillData) => void;
  onOpenOrder: (orderId: string) => void;
  onRetry?: (prompt: string) => void;
  waAdminUrl: string;
}

export function ChatTypingBubble(): JSX.Element {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-[4px] px-3 py-2.5 flex flex-col gap-1.5 max-w-[240px] shadow-2xs">
      <div className="flex items-center gap-1.5 h-3" aria-hidden="true">
        <span className="w-2 h-2 rounded-full bg-brand-600 animate-bounce [animation-delay:-0.3s]" />
        <span className="w-2 h-2 rounded-full bg-brand-400 animate-bounce [animation-delay:-0.15s]" />
        <span className="w-2 h-2 rounded-full bg-slate-300 animate-bounce" />
      </div>
      <p className="text-xs text-slate-500 leading-[17.5px]">Asisten sedang mengetik…</p>
    </div>
  );
}

export function ChatMessageBubble({
  message,
  onOpenPickup,
  onOpenOrder,
  onRetry,
  waAdminUrl,
}: ChatMessageBubbleProps): JSX.Element {
  if (message.role === 'user') {
    return (
      <div className="flex flex-col items-end w-full">
        <div className="bg-brand-600 text-white rounded-2xl rounded-br-[4px] px-3 py-2 max-w-[85%] flex flex-col gap-1">
          <p className="text-[13.5px] leading-[19.5px] whitespace-pre-wrap break-words">
            {message.text}
          </p>
          <span className="text-[11px] leading-4 text-right opacity-80 tabular-nums">
            {message.timeLabel}
          </span>
        </div>
      </div>
    );
  }

  if (message.role === 'admin') {
    const isOwner = message.senderRole === 'OWNER';
    const roleLabel = isOwner ? 'Owner' : 'Kasir';
    const displaySender = message.senderName ? `${roleLabel} · ${message.senderName}` : roleLabel;
    return (
      <div className="flex flex-col items-start gap-1 w-full">
        <div
          className={
            isOwner
              ? 'bg-amber-50/80 border border-amber-300 rounded-2xl rounded-bl-[4px] px-3 py-2.5 max-w-[90%] w-fit flex flex-col gap-1.5 shadow-2xs'
              : 'bg-white border border-emerald-200 rounded-2xl rounded-bl-[4px] px-3 py-2.5 max-w-[90%] w-fit flex flex-col gap-1.5 shadow-2xs'
          }
        >
          <span
            className={
              isOwner
                ? 'inline-flex items-center gap-1.5 bg-amber-100 text-amber-900 text-[11px] font-semibold leading-4 px-2 py-0.5 rounded-full self-start'
                : 'inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 text-[11px] font-semibold leading-4 px-2 py-0.5 rounded-full self-start'
            }
          >
            <span
              className={
                isOwner
                  ? 'w-1.5 h-1.5 rounded-full bg-amber-600'
                  : 'w-1.5 h-1.5 rounded-full bg-emerald-600'
              }
            />
            <span>{displaySender}</span>
          </span>
          <p className="text-[13.5px] text-slate-900 leading-[19.5px] whitespace-pre-wrap break-words">
            {message.text}
          </p>
          <span className="text-[11px] leading-4 text-slate-400 tabular-nums">
            {message.timeLabel}
          </span>
        </div>
      </div>
    );
  }

  if (message.state === 'error') {
    return (
      <div className="flex flex-col items-start gap-1 w-full">
        <div className="bg-rose-100 border border-rose-700 rounded-2xl rounded-bl-[4px] px-3 py-2.5 max-w-[90%] flex flex-col gap-2">
          <p className="text-[13px] text-rose-700 leading-[19px]">{message.text}</p>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {message.retryPrompt && onRetry && (
              <button
                type="button"
                onClick={() => onRetry(message.retryPrompt!)}
                className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-900 text-xs font-semibold px-3 py-1.5 rounded-full transition-colors"
              >
                Coba Lagi
              </button>
            )}
            <a
              href={waAdminUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-green-700 hover:bg-green-800 text-white text-xs font-semibold px-3 py-1.5 rounded-full transition-colors"
            >
              Hubungi WA
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (message.state === 'guardrail') {
    return (
      <div className="flex flex-col items-start gap-1 w-full">
        <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-[4px] px-3 py-2.5 max-w-[90%] flex flex-col gap-1.5">
          <p className="text-[13px] text-slate-900 leading-[19px]">{message.text}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1 w-full">
      <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-[4px] px-3 py-2.5 max-w-[90%] w-fit flex flex-col gap-2">
        {message.text && (
          <p className="text-[13.5px] text-slate-900 leading-[19.5px] whitespace-pre-wrap break-words">
            {message.text}
          </p>
        )}

        {message.richBlock?.kind === 'price_table' && (
          <ChatPriceTableBlock
            rows={message.richBlock.rows}
            footnote={message.richBlock.footnote}
          />
        )}

        {message.richBlock?.kind === 'action_card' && (
          <ChatActionCardBlock block={message.richBlock} onOpenPickup={onOpenPickup} />
        )}

        {(message.richBlock?.kind === 'order_status' ||
          message.richBlock?.kind === 'complaint_ticket') && (
          <ChatStatusComplaintBlock block={message.richBlock} onOpenOrder={onOpenOrder} />
        )}
      </div>
    </div>
  );
}
