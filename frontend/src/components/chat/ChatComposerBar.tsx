import React from 'react';
import { Send } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface ChatComposerBarProps {
  value: string;
  isSending: boolean;
  onChange: (next: string) => void;
  onSubmit: () => void;
}

export function ChatComposerBar({
  value,
  isSending,
  onChange,
  onSubmit,
}: ChatComposerBarProps): JSX.Element {
  const hasText = value.trim().length > 0;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isSending && hasText) {
        onSubmit();
      }
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!isSending && hasText) {
          onSubmit();
        }
      }}
      className="bg-white h-[62px] px-3.5 pt-1.5 pb-3 flex items-center gap-2 shrink-0"
    >
      <input
        type="text"
        value={isSending ? '' : value}
        disabled={isSending}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={
          isSending ? 'Menunggu balasan asisten…' : 'Tulis pesan atau kode nota (JBL-YYYYMMDD-NNN)…'
        }
        aria-label="Tulis pesan untuk Asisten JB Laundry"
        className={cn(
          'flex-1 min-w-0 h-11 rounded-full px-3.5 text-sm leading-[21px] focus:outline-none transition-colors',
          isSending
            ? 'bg-slate-50 border border-slate-200 text-slate-500 cursor-not-allowed'
            : hasText
            ? 'bg-white border-[1.5px] border-brand-600 text-slate-900'
            : 'bg-white border border-slate-300 text-slate-900 placeholder:text-slate-500 focus:border-brand-600'
        )}
      />

      <button
        type="submit"
        disabled={isSending || !hasText}
        aria-label="Kirim pesan"
        className={cn(
          'w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-all',
          isSending
            ? 'bg-brand-100 text-brand-600 cursor-wait'
            : hasText
            ? 'bg-brand-600 hover:bg-brand-800 text-white active:scale-95'
            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
        )}
      >
        {isSending ? (
          <span className="flex items-center gap-0.5" aria-hidden="true">
            <span className="w-1.5 h-1.5 rounded-full bg-brand-600 animate-pulse" />
            <span className="w-1.5 h-1.5 rounded-full bg-brand-600 animate-pulse [animation-delay:0.15s]" />
            <span className="w-1.5 h-1.5 rounded-full bg-brand-600 animate-pulse [animation-delay:0.3s]" />
          </span>
        ) : (
          <Send className="w-[18px] h-[18px]" />
        )}
      </button>
    </form>
  );
}
